package main

import (
	"testing"

	"github.com/pion/webrtc/v4"
	"golang.org/x/time/rate"
)

func TestRoomRouting(t *testing.T) {
	table := make(routes)
	s := relay{rooms: make(map[string]map[string]*peer), routes: map[string]routes{"one": table}}
	join := func(room, id string, mic, listen bool) *peer {
		p := &peer{room: room, id: id, mic: mic, listen: listen, fallback: true, queue: make(chan packet, 8), limit: rate.NewLimiter(60, 10)}
		s.join(p)
		return p
	}
	speaker := join("one", "p1", true, true)
	listener := join("one", "p2", false, true)
	quiet := join("one", "p3", true, false)
	other := join("two", "p2", true, true)
	s.forward(speaker, nil, []byte("before routing"))
	table.update(map[string][]string{"p1": {"p2", "p3"}, "p2": {"p1"}, "p3": {"p1", "p2"}})
	s.forward(listener, nil, []byte("muted"))
	listener.muted = map[string]bool{"p1": true}
	s.forward(speaker, nil, []byte("blocked"))
	listener.muted = nil
	speaker.channel = &webrtc.DataChannel{}
	s.forward(speaker, &webrtc.DataChannel{}, []byte("stale"))
	s.forward(speaker, nil, []byte("first"))
	s.forward(speaker, speaker.channel, []byte("early UDP"))
	speaker.fallback = false
	s.forward(speaker, nil, []byte("late TCP"))
	s.forward(speaker, speaker.channel, []byte("upgraded"))
	speaker.fallback = true
	speaker.channel = nil
	s.forward(quiet, nil, []byte("second"))
	table.update(map[string][]string{"p1": {}})
	s.forward(speaker, nil, []byte("too far"))
	table.update(map[string][]string{"p1": {"p2"}})
	s.leave(speaker)
	s.forward(speaker, nil, []byte("left"))
	for _, want := range []string{"p1\x00first", "p1\x00early UDP", "p1\x00upgraded", "p3\x00second"} {
		select {
		case got := <-listener.queue:
			if string(got.frame) != want {
				t.Fatalf("got %q, want %q", got.frame, want)
			}
		default:
			t.Fatalf("missing %q", want)
		}
	}
	if len(speaker.queue) != 1 || string((<-speaker.queue).frame) != "p3\x00second" || len(listener.queue)+len(quiet.queue)+len(other.queue) != 0 {
		t.Fatal("audio reached an unintended listener")
	}
}
