/// <reference types="vite/client" />
import { createDecoder, createEncoder, isOpusError, type OpusDecoderHandle } from 'libopus-wasm';
import worklet from './worklet.js?worker&url';
import { transport } from './transport';

interface Speaker {
  decoder: OpusDecoderHandle;
  node: AudioWorkletNode;
  last: number;
}

function release(node: AudioWorkletNode) {
  node.port.postMessage(null);
  node.port.close();
  node.disconnect();
}

export function call(url: URL, ticket: string, status: (route: string) => void, fail: (reason: string) => void) {
  const audio = new AudioContext({ sampleRate: 48000 });
  const speakers = new Map<string, Speaker>();
  let listening = false;
  let stopped = false;
  let mic: MediaStream | undefined;
  let detach: (() => void) | undefined;
  let attempt = 0;
  if (!audio.audioWorklet || audio.sampleRate !== 48000) {
    void audio.close();
    throw new Error('Voice needs a 48 kHz audio worklet');
  }
  const wire = transport(
    url,
    ticket,
    (id, frame) => {
      void receive(id, frame).catch((err) => {
        if (!stopped && !isOpusError(err)) fail('Playback failed');
      });
    },
    status,
    () => fail('Voice disconnected'),
  );
  const ready = Promise.all([audio.resume(), audio.audioWorklet.addModule(worklet)]);
  void ready.catch(() => {
    if (!stopped) fail('Audio unavailable');
  });

  function forget(id: string) {
    const speaker = speakers.get(id);
    if (!speaker) return;
    speakers.delete(id);
    release(speaker.node);
    speaker.decoder.free();
  }

  async function receive(id: string, frame: Uint8Array) {
    if (!listening || audio.state !== 'running') return;
    let speaker = speakers.get(id);
    if (!speaker) {
      await ready;
      const decoder = await createDecoder({ channels: 1, maxFrameSize: 960 });
      if (stopped || !listening || speakers.has(id)) return decoder.free();
      const node = new AudioWorkletNode(audio, 'playback', { numberOfInputs: 0, outputChannelCount: [1] });
      node.connect(audio.destination);
      speaker = { decoder, node, last: 0 };
      speakers.set(id, speaker);
    }
    speaker.last = performance.now();
    const samples = speaker.decoder.decodeFloat(frame);
    speaker.node.port.postMessage(samples, [samples.buffer]);
  }

  let clock = audio.currentTime;
  let lastFrame = performance.now();
  let recovering = false;
  const check = window.setInterval(() => {
    const now = performance.now();
    for (const [id, speaker] of speakers) if (now - speaker.last > 2000) forget(id);
    // A mobile browser can leave the graph marked running with its render clock frozen.
    const stalled = clock === audio.currentTime || (detach && now - lastFrame > 1500);
    clock = audio.currentTime;
    if (!stalled) recovering = false;
    else if (recovering) fail('Audio paused · tap to retry');
    else {
      recovering = true;
      void audio
        .suspend()
        .then(() => {
          if (!stopped) return audio.resume();
        })
        .catch(() => {
          if (!stopped) fail('Audio paused');
        });
    }
  }, 1500);

  function mute() {
    attempt++;
    mic?.getTracks().forEach((track) => track.stop());
    mic = undefined;
    detach?.();
    detach = undefined;
    wire.settings(false, listening);
  }

  return {
    listen(enabled: boolean) {
      listening = enabled;
      if (!enabled) for (const id of speakers.keys()) forget(id);
      wire.settings(!!detach, listening);
    },
    async speak() {
      const current = ++attempt;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (current !== attempt) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mic = stream;
      stream.getAudioTracks()[0].onended = () => {
        if (current === attempt) fail('Mic disconnected');
      };
      await ready;
      const encoder = await createEncoder({ channels: 1, bitrate: 24000, frameSize: 960 });
      if (current !== attempt) return encoder.free();
      const source = audio.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(audio, 'capture', {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
      });
      lastFrame = performance.now();
      node.port.onmessage = ({ data }) => {
        lastFrame = performance.now();
        if (current === attempt && audio.currentTime - data.at < 0.1) wire.send(encoder.encodeFloat(data.samples));
      };
      detach = () => {
        source.disconnect();
        release(node);
        encoder.free();
      };
      // Keep the capture node rendering. Its output is silent, so there's no local echo.
      source.connect(node).connect(audio.destination);
      wire.settings(true, listening);
    },
    mute,
    close() {
      stopped = true;
      clearInterval(check);
      mute();
      wire.close();
      for (const id of speakers.keys()) forget(id);
      void audio.close();
    },
  };
}
