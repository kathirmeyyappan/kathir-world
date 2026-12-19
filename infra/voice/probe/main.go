package main

import (
	"context"
	_ "embed"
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
)

//go:embed index.html
var page []byte

type pair struct {
	speakers [2]*webrtc.TrackLocalStaticRTP
	taken    [2]bool
}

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
		for i, id := range []string{"a", "b"} {
			track, err := voice.Speaker(id)
			if err != nil {
				return nil, 0, err
			}
			r.speakers[i] = track
		}
		p.rooms[room] = r
	}
	for i, taken := range r.taken {
		if !taken {
			r.taken[i] = true
			return r, i, nil
		}
	}
	return nil, 0, errors.New("both seats occupied")
}

func (p *probe) leave(room string, seat int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	r := p.rooms[room]
	r.taken[seat] = false
	if !r.taken[1-seat] {
		delete(p.rooms, room)
	}
}

func (p *probe) connect(w http.ResponseWriter, req *http.Request) {
	ws, err := websocket.Accept(w, req, nil)
	if err != nil {
		return
	}
	defer ws.CloseNow()
	room := req.Header.Get("x-modal-server-session-id")
	r, seat, err := p.join(room)
	if err != nil {
		ws.Close(websocket.StatusPolicyViolation, err.Error())
		return
	}
	defer p.leave(room, seat)
	var config webrtc.Configuration
	if p.stun != "" {
		config.ICEServers = []webrtc.ICEServer{{URLs: []string{p.stun}}}
	}
	pc, err := webrtc.NewPeerConnection(config)
	if err != nil {
		log.Print(err)
		return
	}
	defer pc.Close()
	pc.OnConnectionStateChange(func(state webrtc.PeerConnectionState) {
		log.Printf("seat %d: WebRTC %s, ICE %s", seat, state, pc.ICEConnectionState())
	})
	ctx, cancel := context.WithTimeout(req.Context(), 25*time.Second)
	defer cancel()
	if err := wsjson.Write(ctx, ws, map[string]any{"seat": seat, "stun": p.stun}); err != nil {
		return
	}
	var offer webrtc.SessionDescription
	if err := wsjson.Read(ctx, ws, &offer); err != nil {
		return
	}
	answer, err := voice.Answer(ctx, pc, offer, r.speakers[seat], r.speakers[1-seat])
	if err != nil {
		log.Print(err)
		return
	}
	if err := wsjson.Write(ctx, ws, answer); err != nil {
		return
	}
	cancel()
	live := ws.CloseRead(req.Context())
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-live.Done():
			return
		case <-ticker.C:
			ctx, cancel := context.WithTimeout(live, 10*time.Second)
			err := ws.Ping(ctx)
			cancel()
			if err != nil {
				return
			}
		}
	}
}

func handler(stun string) http.Handler {
	p := probe{stun: stun, rooms: make(map[string]*pair)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Write(page)
	})
	mux.HandleFunc("GET /voice", p.connect)
	return mux
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8789", "HTTP address")
	stun := flag.String("stun", "", "optional STUN URL for both peers")
	flag.Parse()
	server := http.Server{Addr: *addr, Handler: handler(*stun), ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(server.ListenAndServe())
}
