import { createDecoder, createEncoder } from './node_modules/libopus-wasm/dist/index.js';

export async function socketAudio(audio, analyser, frequency, socket, fail) {
  const encoder = await createEncoder({ channels: 1, bitrate: 24000, frameSize: 960 });
  const decoder = await createDecoder({ channels: 1 });
  const samples = new Float32Array(960);
  const stats = { packets: 0, gaps: 0, skipped: 0, dropped: 0, worstGap: 0 };
  let offset = 0;
  let next = 0;
  let last = 0;
  let timer;

  function send() {
    if (socket.readyState !== WebSocket.OPEN) return;
    // At 24 kbps, 300 bytes is roughly five frames of unsent speech.
    if (socket.bufferedAmount > 300) {
      stats.skipped++;
      return;
    }
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.4 * Math.sin((2 * Math.PI * frequency * (offset + i)) / 48000);
    }
    offset += samples.length;
    try {
      socket.send(encoder.encodeFloat(samples));
    } catch (err) {
      fail(err);
    }
  }

  function receive(data) {
    if (data.byteLength === 0) return;
    const pcm = decoder.decodeFloat(new Uint8Array(data));
    const now = audio.currentTime;
    stats.packets++;
    if (last) stats.worstGap = Math.max(stats.worstGap, now - last);
    last = now;
    if (next < now) {
      if (next) stats.gaps++;
      next = now + 0.06;
    }
    if (next - now > 0.12) {
      stats.dropped++;
      return;
    }
    const buffer = audio.createBuffer(1, pcm.length, 48000);
    buffer.copyToChannel(pcm, 0);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    source.start(next);
    next += buffer.duration;
  }

  return {
    stats,
    receive,
    start() {
      socket.send('websocket');
      timer = setInterval(send, 20);
    },
    close() {
      clearInterval(timer);
      encoder.free();
      decoder.free();
    },
  };
}
