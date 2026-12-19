package main

import (
	"testing"

	"golang.org/x/time/rate"
)

func TestRoomRouting(t *testing.T) {
	s := relay{rooms: make(map[string]map[string]*peer)}
	join := func(room, id string, mic, listen bool) *peer {
		p := &peer{room: room, id: id, mic: mic, listen: listen, queue: make(chan []byte, 4), limit: rate.NewLimiter(60, 10)}
		s.join(p)
		return p
	}
	speaker := join("one", "p1", true, true)
	listener := join("one", "p2", false, true)
	quiet := join("one", "p3", true, false)
	other := join("two", "p2", true, true)
	s.forward(listener, false, []byte("muted"))
	s.forward(speaker, false, []byte("first"))
	s.forward(quiet, false, []byte("second"))
	s.leave(speaker)
	s.forward(speaker, false, []byte("left"))
	for _, want := range []string{"p1\x00first", "p3\x00second"} {
		select {
		case got := <-listener.queue:
			if string(got) != want {
				t.Fatalf("got %q, want %q", got, want)
			}
		default:
			t.Fatalf("missing %q", want)
		}
	}
	if len(speaker.queue) != 1 || string(<-speaker.queue) != "p3\x00second" || len(listener.queue)+len(quiet.queue)+len(other.queue) != 0 {
		t.Fatal("audio reached an unintended listener")
	}
}
