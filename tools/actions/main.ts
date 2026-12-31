/** 動作一覽：把角色會做的每個動作排在一起看。只在開發時用（pnpm actions），不會放進程式裡。 */
import { Avatar } from '../../src/avatar/avatar';
import { ACTS } from '../../src/avatar/calling';
import type { RigFactory } from '../../src/avatar/rig';
import { blocks, load } from '../../src/models';
import { Noise } from '../../src/noise';
import { createPainter } from '../../src/painter';
import { CREW } from '../../src/company';
import { PATIENCE, TURN, TURNS } from '../../src/patience';
import { castOf } from './cast';
import { ENTRIES, type Entry, SOUND_NAMES, STONE_MINUTES } from './list';
import { Performer } from './performer';
import { Troupe } from './troupe';

/** 和實際一樣，一秒畫 30 張。 */
const FRAME_MS = 1000 / 30;
const DEFAULT_MODEL = 'claude_chibi.vrm';
const SHOTS = { peek: '探頭', half: '上半身', whole: '全身' } as const;

const find = <Kind extends HTMLElement>(id: string) => document.getElementById(id) as Kind;
const make = (tag: string, text: string, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

const [status, dialog, time, play, speed] = [find('status'), find<HTMLDialogElement>('closeup'), find<HTMLInputElement>('time'), find('play'), find<HTMLSelectElement>('speed')];
const [sound, trail] = [find<HTMLInputElement>('sound'), find<HTMLInputElement>('trail')];

interface Card {
  readonly performer: Troupe;
  /** 平常放畫布的地方；放大時畫布會搬到上層。 */
  readonly frame: HTMLElement;
  /** 捲到畫面外時不用畫。 */
  visible: boolean;
}

const painter = createPainter({
  onLost: () => (status.textContent = '顯示卡中斷了繪圖，請重新整理。'),
  reload: () => location.reload(),
});
const noise = new Noise();
const cards: Card[] = [];
const crew = chooseCrew();
let opened: Card | null = null;

const watcher = new IntersectionObserver((changes) => {
  for (const { target, isIntersecting } of changes) {
    const card = cards.find(({ frame }) => frame === target);
    if (card) card.visible = isIntersecting;
  }
});

/** 選了什麼都寫在網址上，重新載入就會照著換。 */
function choose(option: string, value: string): void {
  const options = new URLSearchParams(location.search);
  options.set(option, value);
  location.search = options.toString();
}

/** 一起演的動作要看幾個人的。 */
function chooseCrew(): number {
  const wanted = Number(new URLSearchParams(location.search).get('crew'));
  const crew = wanted >= 2 && wanted <= CREW ? Math.floor(wanted) : CREW;
  const picker = find<HTMLSelectElement>('crew');
  for (let count = 2; count <= CREW; count++) picker.append(new Option(`${count} 個人`, `${count}`, false, count === crew));
  picker.addEventListener('change', () => choose('crew', picker.value));
  return crew;
}

/** 選中的模型，後面接著其他的；一起演時每個人是不同的角色。 */
function chooseModels(): readonly [chosen: string, ...others: string[]] {
  // 只要檔名；檔案由 load 讀。
  const names = Object.keys(import.meta.glob('/models/*.vrm')).map((file) => file.slice('/models/'.length));
  const wanted = new URLSearchParams(location.search).get('model');
  const chosen = names.find((name) => name === wanted) ?? names.find((name) => name === DEFAULT_MODEL) ?? names[0] ?? '';
  const picker = find<HTMLSelectElement>('model');
  picker.append(...names.map((name) => new Option(name, name, false, name === chosen)));
  picker.addEventListener('change', () => choose('model', picker.value));
  return castOf(names, chosen);
}

function addButton(entry: Entry): { readonly canvases: readonly HTMLCanvasElement[]; readonly frame: HTMLElement; readonly button: HTMLElement } {
  const button = Object.assign(make('button', '', 'act'), { type: 'button' });
  const frame = make('span', '', 'frame');
  const canvases = Array.from({ length: entry.joint ? crew : 1 }, () => document.createElement('canvas'));
  frame.append(...canvases); // 建立角色時要量大小，所以先放進網頁
  button.append(frame, make('strong', entry.name), make('code', entry.act), make('small', `${SHOTS[entry.shot]}，${entry.when}`));
  const item = document.createElement('li');
  item.append(button);
  find('acts').append(item);
  return { canvases, frame, button };
}

function putBack(): void {
  if (!opened) return;
  const { performer, frame } = opened;
  frame.append(performer.element);
  performer.trailing = false;
  performer.playing = true;
  opened = null;
}

function open(card: Card): void {
  putBack();
  opened = card;
  const { performer } = card;
  const { entry, sounds } = performer;
  find('stage').append(performer.element);
  find('name').replaceChildren(`${entry.name} `, make('code', entry.act));
  find('about').textContent = `${entry.about}（${SHOTS[entry.shot]}，${entry.when}）`;
  time.max = `${entry.length}`;
  find('beats').replaceChildren(
    ...sounds.map(({ sound, at }) => {
      const beat = make('i', '');
      beat.title = SOUND_NAMES[sound];
      beat.style.left = `${(at / entry.length) * 100}%`;
      return beat;
    }),
  );
  const kinds = [...new Set(sounds.map(({ sound }) => SOUND_NAMES[sound]))];
  find('heard').textContent = kinds.length > 0 ? `時間軸上的記號：${kinds.join('、')}` : '這個動作沒有聲音';
  const travels = ACTS[entry.act].travels === true;
  trail.disabled = !travels;
  find('trailLabel').title = travels ? '' : '待在原地的動作沒有殘影';
  performer.trailing = trail.checked;
  showPlaying(true);
  if (!dialog.open) dialog.showModal();
}

function showPlaying(on: boolean): void {
  if (opened) opened.performer.playing = on;
  play.textContent = on ? '暫停' : '播放';
}

/** 往前或往後換一個。 */
function turn(by: number): void {
  if (opened) open(cards[(cards.indexOf(opened) + by + cards.length) % cards.length]!);
}

play.addEventListener('click', () => showPlaying(!opened?.performer.playing));
time.addEventListener('input', () => {
  opened?.performer.seek(time.valueAsNumber);
  showPlaying(false);
});
trail.addEventListener('change', () => {
  if (opened) opened.performer.trailing = trail.checked;
});
find('previous').addEventListener('click', () => turn(-1));
find('next').addEventListener('click', () => turn(1));
find('close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', ({ target }) => {
  if (target === dialog) dialog.close(); // 點到旁邊暗掉的地方
});
dialog.addEventListener('close', () => {
  putBack();
  noise.rest();
});

let last = performance.now();
function draw(now: number): void {
  requestAnimationFrame(draw);
  if (now - last < FRAME_MS - 2) return;
  const delta = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!opened) {
    for (const { performer, visible } of cards) if (visible) performer.update(delta);
    return;
  }
  const { performer } = opened;
  const heard = performer.update(delta * Number(speed.value));
  if (sound.checked) for (const one of heard) noise.play(one, 1);
  if (performer.playing) time.value = `${performer.seconds}`;
  find('clock').textContent = `${performer.seconds.toFixed(2)} / ${performer.entry.length.toFixed(2)} 秒`;
}

async function start(): Promise<void> {
  find('order').textContent = `照實際出現的順序。先探頭 ${PATIENCE} 秒，之後每 ${TURN} 秒換一個，${TURNS.length} 次一輪；約 ${STONE_MINUTES} 分鐘都沒回應就變成石頭。點一下可以放大。`;
  const names = chooseModels();
  let problem = '';
  const read = (name: string): Promise<RigFactory> =>
    load(name, painter.upload).catch((error: unknown) => {
      console.error(error);
      problem = `讀不到 ${name || 'models 資料夾裡的模型'}，先用方塊人代替。`;
      return blocks;
    });
  const models = await Promise.all(names.slice(0, crew).map(read));
  requestAnimationFrame(draw);
  for (const entry of ENTRIES) {
    const { canvases, frame, button } = addButton(entry);
    const count = canvases.length;
    const members: Performer[] = [];
    for (const [index, canvas] of canvases.entries()) {
      const avatar = new Avatar(await models[index % models.length]!());
      members.push(new Performer(entry, canvas, avatar, painter, entry.joint ? { index, count } : undefined));
    }
    const performer = new Troupe(members);
    frame.append(performer.element);
    const card: Card = { performer, frame, visible: true };
    button.addEventListener('click', () => open(card));
    cards.push(card);
    watcher.observe(frame);
  }
  status.textContent = problem;
  status.hidden = problem === '';
}

start().catch((error: unknown) => {
  console.error(error);
  status.textContent = `打不開：${error instanceof Error ? error.message : String(error)}`;
});
