package main

import (
	"testing"

	"golang.org/x/time/rate"
)

func TestRoomRouting(t *testing.T) {
	table := make(routes)
	s := relay{rooms: make(map[string]map[string]*peer), routes: map[string]routes{"one": table}}
	join := func(room, id string, mic, listen bool) *peer {
		p := &peer{room: room, id: id, mic: mic, listen: listen, queue: make(chan packet, 4), limit: rate.NewLimiter(60, 10)}
		s.join(p)
		return p
	}
	speaker := join("one", "p1", true, true)
	listener := join("one", "p2", false, true)
	quiet := join("one", "p3", true, false)
	other := join("two", "p2", true, true)
	s.forward(speaker, false, []byte("before routing"))
	table.update(map[string][]string{"p1": {"p2", "p3"}, "p2": {"p1"}, "p3": {"p1", "p2"}})
	s.forward(listener, false, []byte("muted"))
	listener.muted = map[string]bool{"p1": true}
	s.forward(speaker, false, []byte("blocked"))
	listener.muted = nil
	s.forward(speaker, false, []byte("first"))
	s.forward(quiet, false, []byte("second"))
	table.update(map[string][]string{"p1": {}})
	s.forward(speaker, false, []byte("too far"))
	table.update(map[string][]string{"p1": {"p2"}})
	s.leave(speaker)
	s.forward(speaker, false, []byte("left"))
	for _, want := range []string{"p1\x00first", "p3\x00second"} {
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
