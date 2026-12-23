import { VOICE_RANGE, WORLD_STRUCTURES, type Audibility, type Vec3 } from '@world/shared';
import { createLimiter } from '../audio/level';
import { distance } from '../audio/space';

const FULL = 15;
const WALL_FACTOR = 2;

export function voiceLevel(d: number) {
  const t = Math.max(0, Math.min(1, (d - FULL) / (VOICE_RANGE - FULL)));
  return 1 - t * t * (3 - 2 * t);
}

export function voiceOutput(audio: BaseAudioContext) {
  const volume = audio.createGain();
  const lowCut = new BiquadFilterNode(audio, { type: 'highpass', frequency: 100, Q: -3 });
  const presence = new BiquadFilterNode(audio, { type: 'peaking', frequency: 3000, Q: 0.8, gain: 3 });
  const boost = new GainNode(audio, { gain: 2.5 });
  volume.connect(lowCut).connect(presence).connect(boost).connect(createLimiter(audio));
  return volume;
}

export function spatial(audio: AudioContext, source: AudioNode, output: AudioNode) {
  const gain = new GainNode(audio, { gain: 0 });
  const pan = audio.createStereoPanner();
  let distanceFactor = 1;
  let checkAt = 0;
  source.connect(gain).connect(pan).connect(output);
  return {
    update(me: Vec3, yaw: number, at: Vec3, audibility: Audibility) {
      const d = audibility === 'proximity' ? distance(me, at) : 0;
      const time = audio.currentTime;
      if (d * WALL_FACTOR > FULL && d < VOICE_RANGE && time >= checkAt) {
        distanceFactor = WORLD_STRUCTURES.clear(me, at) ? 1 : WALL_FACTOR;
        checkAt = time + 0.1 + Math.random() * 0.1;
      }
      const level = voiceLevel(d * distanceFactor);
      const right = d ? (at.x - me.x) * Math.cos(yaw) - (at.z - me.z) * Math.sin(yaw) : 0;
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
