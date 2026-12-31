/** 哪種程式用哪個模型，由專案裡的 models.json 決定。 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type Source, SOURCES } from '../shared/windows.ts';

/** 沒有指定，或指定的檔案不存在時用的模型。 */
export const DEFAULT_MODEL = 'claude_chibi.vrm';

/** 每種程式的模型檔名。 */
export type Casting = Readonly<Record<Source, string>>;

type Warn = (problem: string) => void;

/** text：設定檔的內容；files：models 資料夾裡的檔案。寫錯的地方用預設的模型，不會因此開不起來。 */
export function parseCasting(text: string, files: readonly string[], warn: Warn): Casting {
  const wanted = parse(text, warn);
  for (const name of Object.keys(wanted)) {
    if (!SOURCES.some((source) => source === name)) warn(`不認得「${name}」，可以指定的是 ${SOURCES.join('、')}`);
  }
  const modelOf = (source: Source): string => {
    const model = wanted[source];
    if (model === undefined) return DEFAULT_MODEL;
    // Windows 的檔名不分大小寫。
    const file = typeof model === 'string' && files.find((name) => name.toLowerCase() === model.toLowerCase());
    if (file) return file;
    warn(`${source} 指定的 ${JSON.stringify(model)} 不在 models 資料夾裡，改用 ${DEFAULT_MODEL}`);
    return DEFAULT_MODEL;
  };
  return Object.fromEntries(SOURCES.map((source) => [source, modelOf(source)])) as Record<Source, string>;
}

function parse(text: string, warn: Warn): Record<string, unknown> {
  try {
    const content: unknown = JSON.parse(text.replace(/^\uFEFF/, '')); // 有些 Windows 編輯器會在開頭加上看不見的 BOM
    if (typeof content === 'object' && content !== null && !Array.isArray(content)) return content as Record<string, unknown>;
    warn('最外層要是 { }');
  } catch (error: unknown) {
    warn(`不是正確的 JSON，全部改用 ${DEFAULT_MODEL}：${(error as Error).message}`);
  }
  return {};
}

/** 每次都重新讀，改完設定只要重新載入，不用重開程式。everyone：不看設定，全部都用這個模型。 */
export function readCasting(project: string, everyone?: string): Casting {
  const settings = everyone
    ? JSON.stringify(Object.fromEntries(SOURCES.map((source) => [source, everyone])))
    : attempt(() => readFileSync(path.join(project, 'models.json'), 'utf8'), '{}');
  const files = attempt(() => readdirSync(path.join(project, 'models')), []);
  return parseCasting(settings, files, (problem) => console.warn(`[${everyone ? '測試模式' : 'models.json'}] ${problem}`));
}

/** 檔案或資料夾不存在時用 otherwise。 */
function attempt<T>(read: () => T, otherwise: T): T {
  try {
    return read();
  } catch {
    return otherwise;
  }
}
