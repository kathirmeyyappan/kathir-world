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
    this.lead = [];
    this.tail = 0;
    this.lastPost = 0;
    this.port.onmessage = () => {
      this.closed = true;
    };
    this.used = 0;
  }

  send(samples, loud, at) {
    this.port.postMessage({ samples, loud, at }, [samples.buffer]);
    this.lastPost = currentTime;
  }

  capture(samples) {
    const active = loud(samples);
    // Keep 40 ms before speech and 300 ms after it for soft syllables.
    if (active) this.tail = 15;
    else if (this.tail) this.tail--;
    else {
      this.lead.push(samples);
      if (currentTime - this.lastPost >= 0.5) {
        this.port.postMessage(null);
        this.lastPost = currentTime;
      }
      return this.lead.length > 2 ? this.lead.shift() : new Float32Array(frame);
    }
    while (this.lead.length) {
      const at = currentTime - this.lead.length * 0.02;
      this.send(this.lead.shift(), false, at);
    }
    this.send(samples, active, currentTime);
    return new Float32Array(frame);
  }

  process(inputs) {
    if (this.closed) return false;
    const input = inputs[0][0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.samples[this.used++] = input[i];
      if (this.used === frame) {
        this.samples = this.capture(this.samples);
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
    this.lastPacket = -Infinity;
    this.target = minimum;
    this.stable = 0;
    this.port.onmessage = ({ data }) => {
      if (!data) {
        this.closed = true;
        return;
      }
      // A pause between phrases isn't network jitter.
      if (currentTime - this.lastPacket > 0.3) this.target = minimum;
      this.lastPacket = currentTime;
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
