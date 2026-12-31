/** 動作一覽：把角色會做的每個動作排在一起看。只在開發時用（npm run actions），不會放進程式裡。 */
import { Avatar } from '../../src/avatar/avatar';
import { ACTS } from '../../src/avatar/calling';
import { blocks, load } from '../../src/models';
import { Noise } from '../../src/noise';
import { createPainter } from '../../src/painter';
import { PATIENCE, TURN, TURNS } from '../../src/patience';
import { ENTRIES, type Entry, SOUND_NAMES, STONE_MINUTES } from './list';
import { Performer } from './performer';

/** 和實際一樣，一秒畫 30 張。 */
const FRAME_MS = 1000 / 30;
const DEFAULT_MODEL = 'claude_chibi.vrm';
const SHOTS = { peek: '探頭', half: '上半身', whole: '全身' } as const;

const find = <Kind extends HTMLElement>(id: string) => document.getElementById(id) as Kind;
const make = (tag: string, text: string, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

const [status, dialog, time, play, speed] = [find('status'), find<HTMLDialogElement>('closeup'), find<HTMLInputElement>('time'), find('play'), find<HTMLSelectElement>('speed')];
const [sound, trail] = [find<HTMLInputElement>('sound'), find<HTMLInputElement>('trail')];

interface Card {
  readonly performer: Performer;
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
let opened: Card | null = null;

const watcher = new IntersectionObserver((changes) => {
  for (const { target, isIntersecting } of changes) {
    const card = cards.find(({ frame }) => frame === target);
    if (card) card.visible = isIntersecting;
  }
});

function chooseModel(): string {
  // 只要檔名；檔案由 load 讀。
  const names = Object.keys(import.meta.glob('/models/*.vrm')).map((file) => file.slice('/models/'.length));
  const wanted = new URLSearchParams(location.search).get('model');
  const chosen = names.find((name) => name === wanted) ?? names.find((name) => name === DEFAULT_MODEL) ?? names[0] ?? '';
  const picker = find<HTMLSelectElement>('model');
  picker.append(...names.map((name) => new Option(name, name, false, name === chosen)));
  picker.addEventListener('change', () => (location.search = new URLSearchParams({ model: picker.value }).toString()));
  return chosen;
}

function addButton(entry: Entry): { readonly canvas: HTMLCanvasElement; readonly frame: HTMLElement; readonly button: HTMLElement } {
  const button = Object.assign(make('button', '', 'act'), { type: 'button' });
  const frame = make('span', '', 'frame');
  const canvas = document.createElement('canvas');
  frame.append(canvas);
  button.append(frame, make('strong', entry.name), make('code', entry.act), make('small', `${SHOTS[entry.shot]}，${entry.when}`));
  const item = document.createElement('li');
  item.append(button);
  find('acts').append(item);
  return { canvas, frame, button };
}

function putBack(): void {
  if (!opened) return;
  const { performer, frame } = opened;
  frame.append(performer.canvas);
  performer.trailing = false;
  performer.playing = true;
  opened = null;
}

function open(card: Card): void {
  putBack();
  opened = card;
  const { performer } = card;
  const { entry, sounds } = performer;
  find('stage').append(performer.canvas);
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
  if (heard && sound.checked) noise.play(heard, 1);
  if (performer.playing) time.value = `${performer.seconds}`;
  find('clock').textContent = `${performer.seconds.toFixed(2)} / ${performer.entry.length.toFixed(2)} 秒`;
}

async function start(): Promise<void> {
  find('order').textContent = `照實際出現的順序。先探頭 ${PATIENCE} 秒，之後每 ${TURN} 秒換一個，${TURNS.length} 次一輪；約 ${STONE_MINUTES} 分鐘都沒回應就變成石頭。點一下可以放大。`;
  const name = chooseModel();
  let problem = '';
  const model = await load(name, painter.upload).catch((error: unknown) => {
    console.error(error);
    problem = `讀不到 ${name || 'models 資料夾裡的模型'}，先用方塊人代替。`;
    return blocks;
  });
  requestAnimationFrame(draw);
  for (const entry of ENTRIES) {
    const avatar = new Avatar(await model());
    const { canvas, frame, button } = addButton(entry);
    const card: Card = { performer: new Performer(entry, canvas, avatar, painter), frame, visible: true };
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
