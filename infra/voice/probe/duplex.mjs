// The audio clock supplies 48 kHz mono samples in blocks that need not align with Opus frames.
const frame = 960;
const minimum = 3 * frame;
const maximum = 7 * frame;

class Duplex extends AudioWorkletProcessor {
  constructor() {
    super();
    this.input = new Float32Array(frame);
    this.used = 0;
    this.ring = new Float32Array(maximum + 3 * frame);
    this.read = 0;
    this.write = 0;
    this.playing = false;
    this.target = minimum;
    this.stable = 0;
    this.gaps = 0;
    this.dropped = 0;
    this.port.onmessage = ({ data }) => {
      for (let i = 0; i < data.length; i++) {
        this.ring[this.write++ % this.ring.length] = data[i];
      }
      // Discard old audio if a stalled connection delivers a large burst.
      while (this.write - this.read > this.target + 3 * frame) {
        this.read += frame;
        this.dropped++;
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0][0];
    const output = outputs[0][0];
    for (let i = 0; i < output.length; i++) {
      this.input[this.used++] = input?.[i] ?? 0;
      if (this.used === frame) {
        const samples = this.input;
        this.port.postMessage(
          {
            samples,
            at: currentTime,
            gaps: this.gaps,
            dropped: this.dropped,
            bufferMs: this.target / 48,
          },
          [samples.buffer],
        );
        this.input = new Float32Array(frame);
        this.used = 0;
      }
    }

    const queued = this.write - this.read;
    if (!this.playing && queued < this.target) return true;
    this.playing = true;
    // Ease excess delay out over time without cutting out an entire speech frame.
    const rate = queued > this.target + frame ? 1.005 : 1;
    for (let i = 0; i < output.length; i++) {
      if (this.read + rate > this.write) {
        this.playing = false;
        this.read = this.write;
        this.gaps++;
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
    this.stable += output.length;
    if (this.stable >= 10 * sampleRate) {
      this.target = Math.max(minimum, this.target - frame);
      this.stable = 0;
    }
    return true;
  }
}

registerProcessor('voice-duplex', Duplex);
