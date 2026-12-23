// Each listener gets separate Opus frames tagged with the speaker's game ID.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/pion/webrtc/v4"
	"golang.org/x/time/rate"
)

type relay struct {
	stun   string
	mu     sync.Mutex
	rooms  map[string]map[string]*peer
	routes map[string]routes
}

type packet struct {
	from  *peer
	frame []byte
}

type peer struct {
	room, id              string
	mic, listen, fallback bool
	muted                 map[string]bool
	pc                    *webrtc.PeerConnection
	channel               *webrtc.DataChannel
	queue                 chan packet
	limit                 *rate.Limiter
}

func (s *relay) join(p *peer) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.rooms[p.room] == nil {
		s.rooms[p.room] = make(map[string]*peer)
	}
	s.rooms[p.room][p.id] = p
}

func (s *relay) leave(p *peer) {
	s.mu.Lock()
	defer s.mu.Unlock()
	room := s.rooms[p.room]
	if room[p.id] == p {
		delete(room, p.id)
		if len(room) == 0 {
			delete(s.rooms, p.room)
		}
	}
}

func (s *relay) forward(p *peer, dc *webrtc.DataChannel, opus []byte) {
	if len(opus) == 0 || len(opus) > 1275 || !p.limit.Allow() {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	room := s.rooms[p.room]
	// The first UDP frame can beat the upgrade message on the socket.
	if room[p.id] != p || !p.mic || (dc == nil && !p.fallback) || (dc != nil && dc != p.channel) {
		return
	}
	frame := append([]byte(p.id+"\x00"), opus...)
	for id := range s.routes[p.room][p.id] {
		listener := room[id]
		if listener == nil || listener == p || !listener.listen || listener.muted[p.id] {
			continue
		}
		select {
		case listener.queue <- packet{p, frame}:
		default: // Never make one listener wait on another.
		}
	}
}

func (s *relay) send(ctx context.Context, p *peer, ws *websocket.Conn) {
	var lastSocket time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case item := <-p.queue:
			s.mu.Lock()
			dc, fallback := p.channel, p.fallback
			from := item.from
			listen := p.listen && !p.muted[from.id] && from.mic && s.rooms[p.room][from.id] == from && s.routes[p.room][from.id][p.id]
			s.mu.Unlock()
			if !listen {
				continue
			}
			frame := item.frame
			// Finish a burst already in flight on TCP before sending faster UDP frames.
			if fallback || (!lastSocket.IsZero() && time.Since(lastSocket) < time.Second) {
				lastSocket = time.Now()
				deadline, cancel := context.WithTimeout(ctx, time.Second)
				err := ws.Write(deadline, websocket.MessageBinary, frame)
				cancel()
				if err != nil {
					return
				}
			} else if dc != nil && dc.ReadyState() == webrtc.DataChannelStateOpen && dc.BufferedAmount() < 8192 {
				lastSocket = time.Time{}
				_ = dc.Send(frame)
			}
		}
	}
}

func (s *relay) offer(ctx context.Context, p *peer, ws *websocket.Conn, sdp string, attempt int) {
	config := webrtc.Configuration{}
	if s.stun != "" {
		config.ICEServers = []webrtc.ICEServer{{URLs: []string{s.stun}}}
	}
	pc, err := webrtc.NewPeerConnection(config)
	if err != nil {
		return
	}
	s.mu.Lock()
	p.pc = pc
	s.mu.Unlock()
	pc.OnDataChannel(func(dc *webrtc.DataChannel) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if dc.Label() != "voice" || p.channel != nil || p.pc != pc {
			return
		}
		p.channel = dc
		dc.OnMessage(func(msg webrtc.DataChannelMessage) {
			if !msg.IsString {
				s.forward(p, dc, msg.Data)
			} else if string(msg.Data) == "probe" {
				_ = dc.SendText("probe")
			}
		})
	})
	// ICE gathering must not hold up WebSocket audio.
	go func() {
		gather, stop := context.WithTimeout(ctx, 2500*time.Millisecond)
		defer stop()
		answer := negotiate(gather, pc, webrtc.SessionDescription{Type: webrtc.SDPTypeOffer, SDP: sdp})
		if answer != nil {
			_ = wsjson.Write(ctx, ws, map[string]any{"type": "answer", "sdp": answer.SDP, "attempt": attempt})
		} else if attempt == 0 {
			_ = wsjson.Write(ctx, ws, "failed")
		} else {
			_ = wsjson.Write(ctx, ws, map[string]any{"type": "failed", "attempt": attempt})
		}
	}()
}

func negotiate(ctx context.Context, pc *webrtc.PeerConnection, offer webrtc.SessionDescription) *webrtc.SessionDescription {
	if pc.SetRemoteDescription(offer) != nil {
		return nil
	}
	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		return nil
	}
	gathered := webrtc.GatheringCompletePromise(pc)
	if pc.SetLocalDescription(answer) != nil {
		return nil
	}
	select {
	case <-gathered:
		return pc.LocalDescription()
	case <-ctx.Done():
		return nil
	}
}

func (s *relay) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	q := req.URL.Query()
	if req.URL.Path == "/routes" && q.Get("room") != "" {
		s.route(w, req, q.Get("room"))
		return
	}
	if q.Get("room") == "" || q.Get("id") == "" {
		http.NotFound(w, req)
		return
	}
	ws, err := websocket.Accept(w, req, &websocket.AcceptOptions{Subprotocols: []string{"voice"}})
	if err != nil {
		return
	}
	defer ws.CloseNow()
	ws.SetReadLimit(16384)
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	p := &peer{room: q.Get("room"), id: q.Get("id"), queue: make(chan packet, 16), limit: rate.NewLimiter(60, 10)}
	offers := rate.NewLimiter(rate.Every(10*time.Second), 1)
	defer func() {
		if p.pc != nil {
			p.pc.Close()
		}
	}()
	s.join(p)
	defer s.leave(p)
	go s.send(ctx, p, ws)
	if wsjson.Write(ctx, ws, map[string]any{"stun": s.stun, "upgrade": true}) != nil {
		return
	}
	for {
		timeout, done := context.WithTimeout(ctx, 30*time.Second)
		kind, data, err := ws.Read(timeout)
		done()
		if err != nil {
			return
		}
		if kind == websocket.MessageBinary {
			s.forward(p, nil, data)
			continue
		}
		var msg struct {
			Type        string
			SDP         string
			Attempt     int
			Mic, Listen bool
			Muted       []string
		}
		if json.Unmarshal(data, &msg) != nil {
			return
		}
		switch msg.Type {
		case "ping":
			if wsjson.Write(ctx, ws, "pong") != nil {
				return
			}
		case "settings":
			muted := make(map[string]bool, len(msg.Muted))
			for _, id := range msg.Muted {
				muted[id] = true
			}
			s.mu.Lock()
			p.muted = muted
			p.mic, p.listen = msg.Mic, msg.Listen
			s.mu.Unlock()
		case "offer":
			if p.pc == nil && offers.Allow() {
				s.offer(ctx, p, ws, msg.SDP, msg.Attempt)
			}
		case "upgrade":
			s.mu.Lock()
			if p.channel != nil && p.channel.ReadyState() == webrtc.DataChannelStateOpen {
				p.fallback = false
			}
			s.mu.Unlock()
		case "websocket":
			s.mu.Lock()
			pc := p.pc
			p.pc, p.channel = nil, nil
			changed := !p.fallback
			p.fallback = true
			s.mu.Unlock()
			if pc != nil {
				go pc.Close()
			}
			if changed {
				log.Printf("%s: WebSocket audio", p.id)
			}
		default:
			return
		}
	}
}

func main() {
	port := flag.String("port", "8789", "loopback port")
	stun := flag.String("stun", "", "optional STUN URL shared with the browser")
	flag.Parse()
	s := &relay{stun: *stun, rooms: make(map[string]map[string]*peer), routes: make(map[string]routes)}
	server := http.Server{Addr: "127.0.0.1:" + *port, Handler: s, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(server.ListenAndServe())
}
