package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/kathirmeyyappan/kathir-world/infra/voice"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
)

//go:embed index.html socket.mjs duplex.mjs
//go:embed node_modules/libopus-wasm/dist/index.js node_modules/libopus-wasm/dist/generated/*.mjs
//go:embed node_modules/libopus-wasm/LICENSE node_modules/libopus-wasm/THIRD_PARTY_NOTICES.md
var files embed.FS

type peer struct {
	track *webrtc.TrackLocalStaticSample
	queue chan []byte
}

type pair [2]*peer

type probe struct {
	stun  string
	mu    sync.Mutex
	rooms map[string]*pair
}

func (p *probe) join(room string) (*pair, int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	r := p.rooms[room]
	if r == nil {
		r = &pair{}
		p.rooms[room] = r
	}
	for i, client := range r {
		if client == nil {
			r[i] = &peer{}
			return r, i, nil
		}
	}
	return nil, 0, errors.New("both seats occupied")
}

func (p *probe) leave(room string, seat int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	r := p.rooms[room]
	r[seat] = nil
	if r[1-seat] == nil {
		delete(p.rooms, room)
	}
}

func (p *probe) forward(r *pair, seat int, frame []byte) {
	// Padding-only RTP packets carry no Opus data and consume no playback time.
	if len(frame) == 0 {
		return
	}
	p.mu.Lock()
	target := r[1-seat]
	if target == nil {
		p.mu.Unlock()
		return
	}
	track, queue := target.track, target.queue
	p.mu.Unlock()
	if queue != nil {
		select {
		case queue <- frame:
		default: // A slow listener must not block the speaker.
		}
	} else if track != nil {
		// Both probe sources use 20 ms Opus frames. Keep one RTP clock per listener across rejoins.
		_ = track.WriteSample(media.Sample{Data: frame, Duration: 20 * time.Millisecond})
	}
}

func writeFrames(ctx context.Context, ws *websocket.Conn, queue <-chan []byte) {
	for {
		select {
		case <-ctx.Done():
			return
		case data := <-queue:
			timeout, cancel := context.WithTimeout(ctx, time.Second)
			err := ws.Write(timeout, websocket.MessageBinary, data)
			cancel()
			if err != nil {
				return
			}
		}
	}
}

func (p *probe) negotiate(ctx context.Context, r *pair, seat int, offer webrtc.SessionDescription, forward func([]byte)) (*webrtc.PeerConnection, *webrtc.SessionDescription, error) {
	config := webrtc.Configuration{}
	if p.stun != "" {
		config.ICEServers = []webrtc.ICEServer{{URLs: []string{p.stun}}}
	}
	pc, err := webrtc.NewPeerConnection(config)
	if err != nil {
		return nil, nil, err
	}
	pc.OnConnectionStateChange(func(state webrtc.PeerConnectionState) {
		log.Printf("seat %d: WebRTC %s, ICE %s", seat, state, pc.ICEConnectionState())
	})
	track, err := voice.Speaker("other")
	if err != nil {
		pc.Close()
		return nil, nil, err
	}
	answer, err := voice.Answer(ctx, pc, offer, forward, track)
	if err != nil {
		pc.Close()
		return nil, nil, err
	}
	p.mu.Lock()
	r[seat].track = track
	p.mu.Unlock()
	return pc, answer, nil
}

func (p *probe) connect(w http.ResponseWriter, req *http.Request) {
	ws, err := websocket.Accept(w, req, nil)
	if err != nil {
		return
	}
	defer ws.CloseNow()
	room := req.Header.Get("x-modal-server-session-id")
	mic := req.URL.Query().Get("source") == "mic"
	if mic {
		room += "/mic"
	}
	r, seat, err := p.join(room)
	if err != nil {
		ws.Close(websocket.StatusPolicyViolation, err.Error())
		return
	}
	defer p.leave(room, seat)
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	if err := wsjson.Write(ctx, ws, map[string]any{"seat": seat, "stun": p.stun}); err != nil {
		return
	}

	autoDeadline := time.Now().Add(3 * time.Second)
	var pc *webrtc.PeerConnection
	defer func() {
		if pc != nil {
			pc.Close()
		}
		log.Printf("seat %d: closed", seat)
	}()
	forward := func(frame []byte) { p.forward(r, seat, frame) }
	socketMode := false
	for {
		// Browsers send a ping every second, even while waiting for the other seat.
		timeout, stop := context.WithTimeout(ctx, 30*time.Second)
		kind, data, err := ws.Read(timeout)
		stop()
		if err != nil {
			return
		}
		switch {
		case kind == websocket.MessageText && string(data) == "ping":
			if ws.Write(ctx, websocket.MessageText, []byte("pong")) != nil {
				return
			}
		case kind == websocket.MessageText && (socketMode || pc != nil) && string(data) != "websocket":
			// Only log numeric counters and booleans supplied by the browser.
			var report struct {
				Heard, Fallback, Stalled, MicMuted                   bool
				Packets, Sent, RTT, Gaps, Dropped, Skipped, BufferMs int
			}
			if json.Unmarshal(data, &report) != nil {
				return
			}
			log.Printf("seat %d: websocket=%t mic=%t %+v", seat, socketMode, mic, report)
		case kind == websocket.MessageText && string(data) == "websocket" && !socketMode:
			if pc != nil {
				pc.Close()
				pc = nil
			}
			socketMode = true
			ws.SetReadLimit(1275)
			queue := make(chan []byte, 3)
			p.mu.Lock()
			r[seat].queue = queue
			p.mu.Unlock()
			go writeFrames(ctx, ws, queue)
			log.Printf("seat %d: WebSocket audio", seat)
		case kind == websocket.MessageBinary && socketMode:
			forward(data)
		case kind == websocket.MessageText && pc == nil && !socketMode:
			var offer webrtc.SessionDescription
			if json.Unmarshal(data, &offer) != nil || offer.Type != webrtc.SDPTypeOffer {
				return
			}
			var answer *webrtc.SessionDescription
			deadline := time.Now().Add(8 * time.Second)
			if req.URL.Query().Get("mode") == "auto" {
				deadline = autoDeadline
			}
			gather, done := context.WithDeadline(ctx, deadline)
			pc, answer, err = p.negotiate(gather, r, seat, offer, forward)
			done()
			if err != nil {
				log.Printf("seat %d: WebRTC setup failed", seat)
				if ws.Write(ctx, websocket.MessageText, []byte("failed")) != nil {
					return
				}
				continue
			}
			if wsjson.Write(ctx, ws, answer) != nil {
				return
			}
		default:
			return
		}
	}
}

func handler(stun string) http.Handler {
	p := probe{stun: stun, rooms: make(map[string]*pair)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFileFS(w, r, files, "index.html")
	})
	mux.HandleFunc("GET /voice", p.connect)
	mux.Handle("GET /", http.FileServerFS(files))
	return mux
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8789", "HTTP address")
	stun := flag.String("stun", "", "optional STUN URL for both peers")
	flag.Parse()
	server := http.Server{Addr: *addr, Handler: handler(*stun), ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(server.ListenAndServe())
}
