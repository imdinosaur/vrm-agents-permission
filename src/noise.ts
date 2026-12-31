import type { Sound } from './avatar/calling';

/** 全部一起的音量（0～1）；實際多大聲還要看系統的音量。 */
const MASTER = 0.5;

type Voice = (context: BaseAudioContext, out: AudioNode, at: number) => void;

/** 在 at 秒開始，attack 秒內變大聲，再用 decay 秒慢慢消失。 */
function envelope(context: BaseAudioContext, out: AudioNode, at: number, peak: number, attack: number, decay: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  gain.connect(out);
  return gain;
}

function tone(context: BaseAudioContext, out: AudioNode, type: OscillatorType, at: number, seconds: number, pitches: readonly number[]): void {
  const oscillator = context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(pitches[0]!, at);
  pitches.slice(1).forEach((pitch, index) => {
    oscillator.frequency.exponentialRampToValueAtTime(pitch, at + (seconds * (index + 1)) / (pitches.length - 1));
  });
  oscillator.connect(out);
  oscillator.start(at);
  oscillator.stop(at + seconds);
}

/** 尖尖的一聲「欸！」：音調往上揚，再用兩個濾波器模仿張開的嘴。 */
const shout: Voice = (context, out, at) => {
  const gain = envelope(context, out, at, 2.4, 0.04, 0.5); // 濾波器會濾掉大部分的音量，所以要放大
  for (const [frequency, q] of [[850, 5], [1900, 7]] as const) {
    const mouth = context.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.frequency.value = frequency;
    mouth.Q.value = q;
    mouth.connect(gain);
    tone(context, mouth, 'sawtooth', at, 0.54, [440, 740, 690, 600]);
  }
};

/** 搖一下手搖鈴。 */
const bell: Voice = (context, out, at) => {
  for (const [pitch, volume, decay] of [[1760, 0.5, 0.5], [2637, 0.28, 0.35], [4186, 0.14, 0.2]] as const) {
    tone(context, envelope(context, out, at, volume, 0.004, decay), 'sine', at, decay + 0.01, [pitch, pitch]);
  }
};

/** 敲玻璃的「咚」：低音往下掉，加上碰到的那一下。 */
const knock: Voice = (context, out, at) => {
  tone(context, envelope(context, out, at, 1, 0.003, 0.16), 'sine', at, 0.17, [240, 75]);
  tone(context, envelope(context, out, at, 0.35, 0.001, 0.03), 'square', at, 0.035, [1300, 500]);
};

/** 槌子敲裂玻璃：很重的一聲「砰」，加上尖尖的碎裂聲。 */
const smash: Voice = (context, out, at) => {
  tone(context, envelope(context, out, at, 1.5, 0.002, 0.28), 'sine', at, 0.29, [190, 48]);
  tone(context, envelope(context, out, at, 0.5, 0.001, 0.05), 'square', at, 0.06, [1700, 300]);
  for (const [late, pitch, volume] of [[0.01, 5200, 0.3], [0.03, 3900, 0.32], [0.05, 6400, 0.22], [0.09, 4600, 0.24], [0.14, 5700, 0.16], [0.21, 4300, 0.14], [0.3, 6100, 0.09]] as const) {
    tone(context, envelope(context, out, at + late, volume, 0.001, 0.07), 'triangle', at + late, 0.08, [pitch, pitch * 0.82]);
  }
};

/** 小小的腳步聲「噠」。 */
const step: Voice = (context, out, at) => {
  tone(context, envelope(context, out, at, 0.45, 0.002, 0.06), 'triangle', at, 0.07, [420, 160]);
};

/** 石頭倒在地上：很低的一聲「咚」，加上碎石子的聲音。 */
const thud: Voice = (context, out, at) => {
  tone(context, envelope(context, out, at, 1.6, 0.004, 0.45), 'sine', at, 0.46, [130, 38]);
  tone(context, envelope(context, out, at, 0.5, 0.002, 0.07), 'square', at, 0.08, [320, 90]);
  tone(context, envelope(context, out, at + 0.36, 0.5, 0.004, 0.2), 'sine', at + 0.36, 0.21, [110, 45]);
};

/** 石頭裂開、碎成一堆：大大小小的石塊接連掉下來。 */
const crumble: Voice = (context, out, at) => {
  for (const [late, pitch, volume] of [[0, 900, 0.4], [0.07, 620, 0.35], [0.2, 210, 0.9], [0.27, 340, 0.6], [0.33, 170, 1], [0.41, 420, 0.5], [0.48, 250, 0.7], [0.58, 520, 0.35], [0.7, 380, 0.25]] as const) {
    tone(context, envelope(context, out, at + late, volume, 0.002, 0.09), 'triangle', at + late, 0.1, [pitch, pitch * 0.4]);
  }
};

export const VOICES: Readonly<Record<Sound, Voice>> = { shout, bell, knock, smash, step, thud, crumble };

/** 聲音都是現場合成的，不用音檔。第一次要發出聲音時才打開，沒有人在吵時暫停，不佔著喇叭。 */
export class Noise {
  private context: AudioContext | null = null;

  /** volume：0～1。 */
  play(sound: Sound, volume: number): void {
    this.context ??= new AudioContext();
    const { context } = this;
    if (context.state === 'suspended') void context.resume();
    const gain = context.createGain();
    gain.gain.value = MASTER * volume;
    gain.connect(context.destination);
    VOICES[sound](context, gain, context.currentTime + 0.01);
    setTimeout(() => gain.disconnect(), 1000);
  }

  rest(): void {
    if (this.context?.state === 'running') void this.context.suspend();
  }
}
