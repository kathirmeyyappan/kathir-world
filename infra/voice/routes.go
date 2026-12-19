package main

import (
	"context"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

type roles struct {
	Mic    bool `json:"mic"`
	Listen bool `json:"listen"`
}

type routes map[string]map[string]bool

func (r routes) update(changes map[string][]string) {
	for id, ids := range changes {
		delete(r, id)
		if len(ids) == 0 {
			continue
		}
		r[id] = make(map[string]bool, len(ids))
		for _, target := range ids {
			r[id][target] = true
		}
	}
}

// Only the local room host can open this path. Losing it revokes every route.
func (s *relay) route(w http.ResponseWriter, req *http.Request, room string) {
	ws, err := websocket.Accept(w, req, nil)
	if err != nil {
		return
	}
	defer ws.CloseNow()
	ws.SetReadLimit(64 << 10)
	table := make(routes)
	defer func() {
		s.mu.Lock()
		delete(s.routes, room)
		s.mu.Unlock()
	}()
	tick := time.NewTicker(200 * time.Millisecond)
	defer tick.Stop()
	for {
		peers := make(map[string]roles)
		s.mu.Lock()
		for id, p := range s.rooms[room] {
			peers[id] = roles{p.mic, p.listen}
		}
		s.mu.Unlock()
		ctx, cancel := context.WithTimeout(req.Context(), time.Second)
		var changes map[string][]string
		err := wsjson.Write(ctx, ws, peers)
		if err == nil {
			err = wsjson.Read(ctx, ws, &changes)
		}
		cancel()
		if err != nil {
			return
		}
		s.mu.Lock()
		table.update(changes)
		s.routes[room] = table
		s.mu.Unlock()
		<-tick.C
	}
}
