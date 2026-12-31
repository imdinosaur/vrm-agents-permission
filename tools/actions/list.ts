/** 動作一覽要放哪些：照 src/patience.ts 輪流的順序，實際看得到什麼就有什麼。 */
import { type ActName, JOINT_ACTS, type Sound } from '../../src/avatar/calling';
import { CRUMBLE, PETRIFY, RESTORE } from '../../src/avatar/stone/timing';
import { JOINT_SHOWN } from '../../src/company';
import { backOut, DUCK, PAUSE, RISE, SHOWN } from '../../src/entrance';
import { PATIENCE, STONE_TURN, TURN, TURNS } from '../../src/patience';
import type { Shot } from '../../src/view';

/** 新增動作時少寫了這裡，型別檢查會提醒。 */
const ABOUT: Readonly<Record<ActName, { readonly name: string; readonly about: string }>> = {
  peeking: { name: '探頭', about: '先露出眼睛偷看，再冒出頭來揮揮手。' },
  hopping: { name: '跳著喊', about: '連跳兩下、張嘴喊你，再停下來看你有沒有反應。' },
  swaying: { name: '左右搖', about: '舉起雙手大幅搖晃，像在搖鈴。' },
  knocking: { name: '拍螢幕', about: '雙手輪流拍三下，再瞪著你等一下。' },
  dashing: { name: '跑來跑去', about: '從螢幕外衝進來，中間跳一下，衝出另一邊再折返。' },
  dancing: { name: '跳舞', about: '跳街舞，邊跳邊往旁邊移動。' },
  scrambling: { name: '慌張亂竄', about: '高舉雙手，在畫面裡慌慌張張地跑來跑去。' },
  frolicking: { name: '手舞足蹈', about: '左踢右踢、張開手腳跳起來，再左右擺動。' },
  raging: { name: '原地發瘋', about: '抱頭亂甩、縮成一團、仰天大叫，再邊轉圈邊跺腳。' },
  hammering: { name: '掄槌子', about: '掄起大木槌敲螢幕三下，越敲越用力，螢幕跟著裂開。' },
  chasing: { name: '你追我跑', about: '第一個舉著手逃，後面的伸長手追，一個接一個跳過同一個地方。' },
  colliding: { name: '撞成一團', about: '從兩邊跑向對方，煞不住撞在一起，彈開後頭昏；三個人時，中間那個被夾住。' },
  chorus: { name: '齊舞', about: '排成一排跳同一支舞，左右對稱，越跳越開。' },
  cheering: { name: '波浪舞', about: '一個接一個舉起雙手跳起來，像球場的觀眾。' },
  petrified: { name: '變成石頭', about: '伸出手、發抖、僵住，從腳開始變成石頭，倒在地上。' },
  crumbled: { name: '碎掉', about: '石頭出現裂縫，一塊塊掉下來，堆成一堆。' },
  restored: { name: '重組回來', about: '石頭掃成網格，重新站起來，變回原本的樣子，開心地跳一下。' },
};

export const SOUND_NAMES: Readonly<Record<Sound, string>> = { shout: '喊聲', bell: '鈴聲', knock: '敲玻璃', smash: '敲裂玻璃', step: '腳步聲', thud: '倒地聲', crumble: '碎石聲' };

/** 看得到的一種樣子；同一個動作，全身和上半身分開算。 */
export interface Entry {
  readonly act: ActName;
  readonly shot: Shot;
  readonly name: string;
  readonly about: string;
  /** 什麼時候會看到。 */
  readonly when: string;
  /** 冒出來要多久（秒）；0 = 一開始就在。 */
  readonly rise: number;
  /** 第幾秒開始縮下去、要多久；Infinity = 不會縮下去。 */
  readonly shown: number;
  readonly duck: number;
  /** 演一輪多久（秒），包含縮下去之後停頓的時間。 */
  readonly length: number;
  /** 要兩、三個人一起演。 */
  readonly joint: boolean;
}

const entry = (act: ActName, shot: Shot, when: string, times: Partial<Pick<Entry, 'rise' | 'shown' | 'duck' | 'length' | 'joint'>> = {}): Entry => {
  const { rise = RISE, shown = SHOWN, duck = DUCK, joint = false } = times;
  return { act, shot, ...ABOUT[act], when, rise, shown, duck, joint, length: times.length ?? shown + duck + PAUSE };
};

const loud = (): Entry[] => {
  const turns = new Map<string, { readonly act: ActName; readonly shot: Shot; readonly at: number[] }>();
  TURNS.forEach(({ act, whole }, index) => {
    const shot = whole ? 'whole' : 'half';
    const one = turns.get(act + shot) ?? { act, shot, at: [] };
    turns.set(act + shot, one);
    one.at.push(index + 1);
  });
  return [...turns.values()].map(({ act, shot, at }) => entry(act, shot, `第 ${at.join('、')} 次`));
};

/** 約幾分鐘後變成石頭。 */
export const STONE_MINUTES = Math.round((PATIENCE + (STONE_TURN - 1) * TURN) / 60);

export const ENTRIES: readonly Entry[] = [
  entry('peeking', 'peek', `前 ${PATIENCE} 秒`, { shown: PATIENCE }),
  ...loud(),
  ...JOINT_ACTS.map((act) => entry(act, 'whole', '兩個以上在等時，隨機', { shown: JOINT_SHOWN, joint: true })),
  entry('petrified', 'whole', `約 ${STONE_MINUTES} 分鐘後`, { shown: Infinity, length: PETRIFY.still + 1.5 }),
  entry('restored', 'whole', '變成石頭後被允許', { rise: 0, shown: RESTORE.duck, duck: RESTORE.end - RESTORE.duck }),
  entry('crumbled', 'whole', '變成石頭後被拒絕', { rise: 0, shown: Infinity, length: CRUMBLE.end + 0.6 }),
];

/** 第 seconds 秒露出多少：0 = 完全看不見，1 = 站好；和 Entrance 演出來的一樣。 */
export function riseAt({ rise, shown, duck }: Entry, seconds: number): number {
  const share = seconds >= shown ? 1 - (seconds - shown) / duck : rise === 0 ? 1 : Math.min(1, seconds / rise);
  return share <= 0 ? 0 : backOut(share);
}
