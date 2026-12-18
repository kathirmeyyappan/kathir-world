package main

import (
	"net/http/httptest"
	"os/exec"
	"testing"
)

func TestBidirectionalAudio(t *testing.T) {
	server := httptest.NewServer(handler(""))
	defer server.Close()
	t.Setenv("VOICE_URL", server.URL)
	out, err := exec.Command("node", "test.mjs").CombinedOutput()
	t.Logf("%s", out)
	if err != nil {
		t.Fatal(err)
	}
}
