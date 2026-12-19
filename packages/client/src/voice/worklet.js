// Mono Opus frames are 20 ms at 48 kHz. Render blocks need not line up with them.
const frame = 960;

// Ignore background noise below -40 dB RMS.
function loud(samples) {
  let energy = 0;
  for (let i = 0; i < samples.length; i++) energy += samples[i] * samples[i];
  return energy > samples.length * 0.0001;
}

class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(frame);
    this.port.onmessage = () => {
      this.closed = true;
    };
    this.used = 0;
  }

  process(inputs) {
    if (this.closed) return false;
    const input = inputs[0][0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.samples[this.used++] = input[i];
      if (this.used === frame) {
        const samples = this.samples;
        this.port.postMessage({ samples, loud: loud(samples), at: currentTime }, [samples.buffer]);
        this.samples = new Float32Array(frame);
        this.used = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture', Capture);

const minimum = 3 * frame;
const maximum = 7 * frame;

class Playback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(maximum + 3 * frame);
    this.read = 0;
    this.write = 0;
    this.playing = false;
    this.lastSignal = -Infinity;
    this.target = minimum;
    this.stable = 0;
    this.port.onmessage = ({ data }) => {
      if (!data) {
        this.closed = true;
        return;
      }
      for (let i = 0; i < data.length; i++) {
        this.ring[this.write++ % this.ring.length] = data[i];
      }
      // Discard old audio if a stalled connection delivers a large burst.
      while (this.write - this.read > this.target + 3 * frame) {
        this.read += frame;
      }
    };
  }

  process(inputs, outputs) {
    if (this.closed) return false;
    const output = outputs[0][0];
    const queued = this.write - this.read;
    if (!this.playing && queued < this.target) return true;
    this.playing = true;
    // Ease excess delay out over time without cutting out an entire speech frame.
    const rate = queued > this.target + frame ? 1.005 : 1;
    for (let i = 0; i < output.length; i++) {
      if (this.read + rate > this.write) {
        this.playing = false;
        this.read = this.write;
        this.target = Math.min(maximum, this.target + frame);
        this.stable = 0;
        return true;
      }
      const index = Math.floor(this.read);
      const a = this.ring[index % this.ring.length];
      const b = this.ring[(index + 1) % this.ring.length];
      output[i] = a + (b - a) * (this.read - index);
      this.read += rate;
    }
    if (currentTime - this.lastSignal >= 0.08 && loud(output)) {
      this.lastSignal = currentTime;
      this.port.postMessage(true);
    }
    this.stable += output.length;
    if (this.stable >= 10 * sampleRate) {
      this.target = Math.max(minimum, this.target - frame);
      this.stable = 0;
    }
    return true;
  }
}

registerProcessor('playback', Playback);
