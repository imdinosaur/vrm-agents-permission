/** 會在螢幕上到處跑的動作，用 Kimodo 的片段做成。 */
import { MathUtils } from 'three';
import type { Act, Beat, Stage } from './calling';
import { blend, type Clip, type Moment, momentOf, secondsOf } from './clip';
import danceClip from './clips/dance.json';
import leapClip from './clips/leap.json';
import runClip from './clips/run.json';
import { limb, type Side } from './posing';
import { type Bones, toRotation } from './rotation';

export const dance: Clip = danceClip;
/** 從跑步騰空跳過去，再落地。 */
const leap: Clip = leapClip;
/** 左右腳各一步，頭尾接得起來。 */
export const run: Clip = runClip;

export const bonesOf = ({ bones }: Moment): Bones => Object.fromEntries([...bones].map(([bone, turn]) => [bone, toRotation(turn)]));

const RUN_SECONDS = secondsOf(run);
/** 一秒跑幾個腿長。 */
export const SPEED = run.along.at(-1)! / RUN_SECONDS;
export const LEAP_SECONDS = secondsOf(leap);
export const LEAP_LENGTH = leap.along.at(-1)!;
/** 跳完時接回跑步的第幾秒，兩邊的姿勢最像；最後 REJOIN 秒慢慢換過去。 */
const RESUME = 0.3;
const REJOIN = 0.27;
/** 跑步的第幾秒腳踩到地；起跳和落地是跳躍的第幾秒。 */
const STEPS = [0.3, 0.66] as const;
export const TAKE_OFF = 0.23;
export const LANDING = 1;

/** 比原本的動作快多少，才有慌張的感覺；Q 版腿短，要跑得更快。 */
const HURRY = { chibi: 1.6, normal: 1.15 } as const;
/** 再快就看不清楚腳步了。 */
const FASTEST = 2.2;
/** 騰空時跳多高，以片段裡的高度為 1；一般身材的腿長，照原本的高度，佔滿螢幕時臉會跳出上緣。 */
export const JUMP = { chibi: 1, normal: 0.45 } as const;
/** 身體朝向旁邊多少（弧度）；不完全側面，才看得到臉。 */
export const SIDEWAYS = 1.2;

/** 從螢幕的一邊跑到另一邊，折返幾次剛好用完這次出現的時間，縮下去時人已經在畫面外。 */
function courseOf({ exits: [left, right], seconds, chibi }: Stage) {
  const length = right - left;
  const leaps = length > LEAP_LENGTH + 1; // 畫面太窄就不跳，不然還在畫面外就起跳了
  const once = leaps ? (length - LEAP_LENGTH) / SPEED + LEAP_SECONDS : length / SPEED;
  const passes = Math.max(1, Math.round((seconds * (chibi ? HURRY.chibi : HURRY.normal)) / once));
  /** 跳躍從第幾秒開始；不跳的話是跑完之後，永遠不會到。 */
  const jumpAt = leaps ? (once - LEAP_SECONDS) / 2 : once;
  return { once, jumpAt, rate: Math.min((passes * once) / seconds, FASTEST) };
}

export const again = (seconds: number) => MathUtils.euclideanModulo(seconds, RUN_SECONDS);

/** 出發後第 seconds 秒的樣子；along 是跑了多遠。 */
export function runAt(seconds: number, jumpAt: number): Moment {
  const jumping = seconds - jumpAt;
  if (jumping < 0) return { ...momentOf(run, again(jumping)), along: seconds * SPEED };
  const landed = jumping - LEAP_SECONDS;
  const next = momentOf(run, again(landed + RESUME));
  const from = jumpAt * SPEED;
  if (landed >= 0) return { ...next, along: from + LEAP_LENGTH + landed * SPEED };
  const jump = momentOf(leap, jumping);
  return blend({ ...jump, along: from + jump.along }, next, MathUtils.smoothstep(landed, -REJOIN, 0));
}

/** 慌慌張張地從螢幕外面衝進來，中間跳一下，衝出另一邊，再折返。 */
export const dashing: Act = {
  travels: true,
  pose(seconds, stage) {
    const { once, jumpAt, rate } = courseOf(stage);
    const time = seconds * rate;
    const toLeft = Math.floor(time / once) % 2 === 0;
    const at = time % once;
    const moment = runAt(at, jumpAt);
    const height = moment.up > 0 ? moment.up * (stage.chibi ? JUMP.chibi : JUMP.normal) : moment.up;
    const airborne = at > jumpAt + TAKE_OFF && at < jumpAt + LANDING;
    return {
      bones: bonesOf(moment),
      expressions: airborne ? { happy: 1 } : { surprised: 0.6 },
      lift: 0,
      step: {
        along: toLeft ? stage.exits[1] - moment.along : stage.exits[0] + moment.along,
        up: height,
        turn: toLeft ? -SIDEWAYS : SIDEWAYS,
      },
    };
  },
  noise(stage) {
    const { once, jumpAt, rate } = courseOf(stage);
    const beats: Beat[] = [{ sound: 'shout', at: jumpAt + TAKE_OFF }, { sound: 'step', at: jumpAt + LANDING }];
    for (const step of STEPS) {
      for (let at = again(step + jumpAt); at < jumpAt; at += RUN_SECONDS) beats.push({ sound: 'step', at });
      for (let at = jumpAt + LEAP_SECONDS + again(step - RESUME); at < once; at += RUN_SECONDS) beats.push({ sound: 'step', at });
    }
    return { period: once / rate, beats: beats.filter(({ at }) => at < once).map(({ sound, at }) => ({ sound, at: at / rate })) };
  },
};

/** 亂竄時離中間最遠多少，以離開畫面的距離為 1；整個人都還在畫面裡。 */
const ROAM = 0.45;
/** 從一邊跑到另一邊最快幾秒。 */
const QUICKEST = 0.75;
/** 折返時腳也不停，每秒至少踩多少（跑步的幾秒）。 */
const SCRAMBLE = 0.35;
/** 大約每隔幾秒一個腳步聲。 */
const PATTER = 0.2;

/** 亂竄的快慢：rate 是每秒幾弧度，轉完一圈剛好來回一趟；far 是離中間最遠多少。 */
function roamOf({ exits: [left, right] }: Stage): { readonly far: number; readonly rate: number } {
  const far = Math.min(-left, right) * ROAM;
  return { far, rate: Math.min(Math.PI / QUICKEST, (SPEED * FASTEST) / far) };
}

/** 高舉著手亂揮時，手臂的樣子（弧度）：ahead 往前伸，lift 往上舉，bend 手肘往上彎，inward 前臂往前收。 */
const FLAILING = {
  normal: { ahead: 0.35, lift: 0.9, bend: 0.35, inward: 0.2 },
  /** 手臂短，舉太高會埋進頭髮裡。 */
  twoHeads: { ahead: 0.35, lift: 0.4, bend: 0.35, inward: 0.2 },
  /** 手比較長，往前伸剛好停在眼睛前面，所以往後張開。 */
  threeHeads: { ahead: -0.5, lift: 0.3, bend: 0, inward: -0.4 },
} as const;

/** 高舉著手亂揮；swing：-1～1。 */
export const flailing = (side: Side, { chibi, slender = 0 }: Stage, swing: number): Bones => {
  const { normal, twoHeads, threeHeads } = FLAILING;
  const angle = (name: keyof typeof normal) => (chibi ? MathUtils.lerp(twoHeads[name], threeHeads[name], slender) : normal[name]);
  return limb(side, {
    Shoulder: [0, 0, 0.12],
    UpperArm: [0, -angle('ahead'), angle('lift') + swing * 0.35],
    LowerArm: [0, -angle('inward'), angle('bend') + swing * 0.45],
    Hand: [0, 0, swing * 0.4],
  });
};

/** 高舉雙手，在畫面裡來回亂跑，不會跑出去。 */
export const scrambling: Act = {
  travels: true,
  pose(seconds, stage) {
    const { far, rate } = roamOf(stage);
    const angle = seconds * rate;
    /** 已經折返幾次，和總共跑了多遠；腳步照跑的距離走，才不會滑。 */
    const turns = Math.floor(angle / Math.PI + 0.5);
    const ran = far * (2 * turns + (turns % 2 === 0 ? 1 : -1) * Math.sin(angle));
    const moment = momentOf(run, again(ran / SPEED + seconds * SCRAMBLE));
    const swing = Math.sin(seconds * 17);
    return {
      bones: { ...bonesOf(moment), ...flailing('left', stage, swing), ...flailing('right', stage, -swing) },
      expressions: { surprised: 0.8 },
      lift: 0,
      step: { along: far * Math.sin(angle), up: moment.up, turn: SIDEWAYS * Math.tanh(3 * Math.cos(angle)) },
    };
  },
  noise(stage) {
    const period = (Math.PI * 2) / roamOf(stage).rate;
    const steps = Math.round(period / PATTER);
    return {
      period,
      // 每次折返時喊一聲。
      beats: [...[0.25, 0.75].map((share): Beat => ({ sound: 'shout', at: period * share })), ...Array.from({ length: steps }, (_, index): Beat => ({ sound: 'step', at: ((index + 0.5) / steps) * period }))],
    };
  },
};

export const DANCE_RATE = 1.15;
/** 片段裡每隔多久（秒）踩一次拍子。 */
const DANCE_BEAT = 0.6;

/** 跳街舞，邊跳邊往旁邊移動。 */
export const dancing: Act = {
  travels: true,
  pose(seconds) {
    const moment = momentOf(dance, seconds * DANCE_RATE);
    return { bones: bonesOf(moment), expressions: { happy: 1 }, lift: 0, step: { along: moment.along, up: moment.up, turn: 0 } };
  },
  noise: () => {
    const period = DANCE_BEAT / DANCE_RATE;
    return { period, beats: [{ sound: 'step', at: 0 }, { sound: 'bell', at: period / 2 }] };
  },
};
