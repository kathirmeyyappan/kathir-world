import { createDecoder, createEncoder } from './node_modules/libopus-wasm/dist/index.js';

export async function socketAudio(audio, analyser, source, socket, fail) {
  if (audio.sampleRate !== 48000) throw new Error('WebSocket audio requires a 48 kHz audio context');
  await audio.audioWorklet.addModule('./duplex.mjs');
  const node = new AudioWorkletNode(audio, 'voice-duplex', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  });
  const encoder = await createEncoder({ channels: 1, bitrate: 24000, frameSize: 960 });
  const decoder = await createDecoder({ channels: 1 });
  const stats = { packets: 0, sent: 0, gaps: 0, skipped: 0, dropped: 0, worstGap: 0, bufferMs: 60 };
  let last = 0;

  node.onprocessorerror = () => fail(new Error('Audio processing stopped'));
  node.port.onmessage = ({ data }) => {
    stats.gaps = data.gaps;
    stats.dropped = data.dropped;
    stats.bufferMs = data.bufferMs;
    if (socket.readyState !== WebSocket.OPEN) return;
    // Bound latency when the main thread stalls or the network backs up.
    if (audio.currentTime - data.at > 0.1 || socket.bufferedAmount > 300) {
      stats.skipped++;
      return;
    }
    try {
      socket.send(encoder.encodeFloat(data.samples));
      stats.sent++;
    } catch (err) {
      fail(err);
    }
  };

  return {
    stats,
    receive(data) {
      if (!data.byteLength) return;
      const pcm = decoder.decodeFloat(new Uint8Array(data));
      const now = audio.currentTime;
      stats.packets++;
      if (last) stats.worstGap = Math.max(stats.worstGap, now - last);
      last = now;
      node.port.postMessage(pcm, [pcm.buffer]);
    },
    start() {
      socket.send('websocket');
      source.connect(node).connect(analyser);
    },
    close() {
      node.port.onmessage = null;
      node.port.close();
      node.disconnect();
      encoder.free();
      decoder.free();
    },
  };
}
