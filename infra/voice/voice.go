// Package voice forwards each speaker's Opus stream to its subscribers.
package voice

import (
	"context"
	"errors"
	"strings"

	"github.com/pion/webrtc/v4"
)

func Speaker(id string) (*webrtc.TrackLocalStaticSample, error) {
	return webrtc.NewTrackLocalStaticSample(webrtc.RTPCodecCapability{
		MimeType: webrtc.MimeTypeOpus, ClockRate: 48000, Channels: 2,
	}, id, id)
}

func Answer(ctx context.Context, pc *webrtc.PeerConnection, offer webrtc.SessionDescription,
	forward func([]byte), listen *webrtc.TrackLocalStaticSample,
) (*webrtc.SessionDescription, error) {
	if offer.Type != webrtc.SDPTypeOffer {
		return nil, errors.New("expected WebRTC offer")
	}
	pc.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		if !strings.EqualFold(track.Codec().MimeType, webrtc.MimeTypeOpus) {
			return
		}
		for {
			packet, _, err := track.ReadRTP()
			if err != nil {
				return
			}
			forward(packet.Payload)
		}
	})
	if err := pc.SetRemoteDescription(offer); err != nil {
		return nil, err
	}
	sender, err := pc.AddTrack(listen)
	if err != nil {
		return nil, err
	}
	go func() {
		for {
			if _, _, err := sender.ReadRTCP(); err != nil {
				return
			}
		}
	}()
	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		return nil, err
	}
	gathered := webrtc.GatheringCompletePromise(pc)
	if err := pc.SetLocalDescription(answer); err != nil {
		return nil, err
	}
	select {
	case <-gathered:
		return pc.LocalDescription(), nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}
