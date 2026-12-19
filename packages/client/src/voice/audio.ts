/// <reference types="vite/client" />
import { createDecoder, createEncoder, isOpusError, type OpusDecoderHandle } from 'libopus-wasm';
import type { Vec3 } from '@world/shared';
import { spatial } from './spatial';
import { createLimiter } from '../audio/level';
import { record } from '../audio/session';
import worklet from './worklet.js?worker&url';
import { transport } from './transport';

interface Speaker {
  decoder: OpusDecoderHandle;
  node: AudioWorkletNode;
  last: number;
  heard: number;
  mix: ReturnType<typeof spatial>;
  audible: boolean;
}

function release(node: AudioWorkletNode) {
  node.port.postMessage(null);
  node.port.close();
  node.disconnect();
}

export function call(
  url: URL,
  ticket: string,
  muted: ReadonlySet<string>,
  status: (route: string) => void,
  fail: (reason: string) => void,
  onOutage: () => void,
) {
  const audio = new AudioContext({ sampleRate: 48000 });
  const output = audio.createGain();
  output.connect(createLimiter(audio));
  const speakers = new Map<string, Speaker>();
  let listening = false;
  let stopped = false;
  let mic: MediaStream | undefined;
  let detach: (() => void) | undefined;
  let attempt = 0;
  let micAt = -Infinity;
  let requesting = false;
  let restoreSession: (() => void) | undefined;
  if (!audio.audioWorklet || audio.sampleRate !== 48000) {
    void audio.close();
    throw new Error('Voice needs a 48 kHz audio worklet');
  }
  const wire = transport(
    url,
    ticket,
    muted,
    (id, frame) => {
      void receive(id, frame).catch((err) => {
        if (!stopped && !isOpusError(err)) fail('Playback failed');
      });
    },
    status,
    onOutage,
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
    speaker.mix.disconnect();
    speaker.decoder.free();
  }

  async function receive(id: string, frame: Uint8Array) {
    if (!listening || muted.has(id) || audio.state !== 'running') return;
    let speaker = speakers.get(id);
    if (!speaker) {
      await ready;
      const decoder = await createDecoder({ channels: 1, maxFrameSize: 960 });
      if (stopped || !listening || muted.has(id) || speakers.has(id)) return decoder.free();
      const node = new AudioWorkletNode(audio, 'playback', { numberOfInputs: 0, outputChannelCount: [1] });
      const mix = spatial(audio, node, output);
      const newSpeaker: Speaker = { decoder, node, mix, last: 0, heard: -Infinity, audible: false };
      node.port.onmessage = () => {
        if (newSpeaker.audible) newSpeaker.heard = performance.now();
      };
      speaker = newSpeaker;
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
    if (requesting || document.hidden) return;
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
    requesting = false;
    micAt = -Infinity;
    mic?.getTracks().forEach((track) => track.stop());
    mic = undefined;
    restoreSession?.();
    restoreSession = undefined;
    detach?.();
    detach = undefined;
    wire.settings(false, listening);
  }

  return {
    update(me: Vec3, yaw: number, players: readonly (Vec3 & { id: string })[]) {
      if (!speakers.size) return;
      for (const [id, speaker] of speakers) {
        const at = players.find((p) => p.id === id);
        if (!at) forget(id);
        else {
          speaker.audible = speaker.mix.update(me, yaw, at);
          if (!speaker.audible) speaker.heard = -Infinity;
        }
      }
    },
    updateMutes() {
      for (const id of muted) forget(id);
      wire.settings(!!detach, listening);
    },
    speaking(id?: string) {
      if (audio.state !== 'running') return false;
      const last = id === undefined ? micAt : speakers.get(id)?.heard;
      return last !== undefined && performance.now() - last < 260;
    },
    listen(gain: number) {
      output.gain.setTargetAtTime(gain, audio.currentTime, 0.01);
      const enabled = gain > 0;
      if (listening === enabled) return;
      listening = enabled;
      if (!listening) for (const id of speakers.keys()) forget(id);
      wire.settings(!!detach, listening);
    },
    async speak() {
      const current = ++attempt;
      requesting = true;
      restoreSession = record();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, autoGainControl: true, echoCancellation: true, noiseSuppression: true },
      });
      if (current !== attempt) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mic = stream;
      stream.getAudioTracks()[0].onended = () => {
        if (current === attempt) fail('Mic disconnected');
      };
      await audio.resume();
      await ready;
      const encoder = await createEncoder({ channels: 1, bitrate: 24000, frameSize: 960 });
      if (current !== attempt) return encoder.free();
      const source = audio.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(audio, 'capture', {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
      });
      requesting = false;
      lastFrame = performance.now();
      node.port.onmessage = ({ data }) => {
        lastFrame = performance.now();
        if (!data || current !== attempt || audio.currentTime - data.at >= 0.1) return;
        if (data.loud) micAt = lastFrame;
        wire.send(encoder.encodeFloat(data.samples));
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
