import { VOICE_RANGE, type Vec3 } from '@world/shared';
import { distance } from '../audio/space';

const FULL = 15;
const LINE = 0.2; // Gain of a character's entry line

export function voiceLevel(d: number) {
  const t = Math.max(0, Math.min(1, (d - FULL) / (VOICE_RANGE - FULL)));
  return LINE * (1 - t * t * (3 - 2 * t));
}

export function spatial(audio: AudioContext, source: AudioNode, output: AudioNode) {
  const gain = new GainNode(audio, { gain: 0 });
  const pan = audio.createStereoPanner();
  source.connect(gain).connect(pan).connect(output);
  return {
    update(me: Vec3, yaw: number, at: Vec3) {
      const d = distance(me, at);
      const level = voiceLevel(d);
      const right = (at.x - me.x) * Math.cos(yaw) - (at.z - me.z) * Math.sin(yaw);
      const time = audio.currentTime;
      gain.gain.setTargetAtTime(level, time, 0.015);
      pan.pan.setTargetAtTime(right / Math.max(1, d), time, 0.015);
      return level > 0;
    },
    disconnect() {
      gain.disconnect();
      pan.disconnect();
    },
  };
}
