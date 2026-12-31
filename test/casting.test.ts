import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { DEFAULT_MODEL, parseCasting, readCasting } from '../electron/casting';

const files = [DEFAULT_MODEL, 'avatar.vrm', '角色.vrm'];
const everyone = { claude: DEFAULT_MODEL, codex: DEFAULT_MODEL, antigravity: DEFAULT_MODEL };

function cast(settings: unknown) {
  const warn = vi.fn<(problem: string) => void>();
  const text = typeof settings === 'string' ? settings : JSON.stringify(settings);
  return { casting: parseCasting(text, files, warn), problems: warn.mock.calls.map(([problem]) => problem) };
}

it('每種程式用自己指定的模型，沒寫到的用預設', () => {
  expect(cast({ claude: 'avatar.vrm', codex: '角色.vrm' })).toEqual({
    casting: { claude: 'avatar.vrm', codex: '角色.vrm', antigravity: DEFAULT_MODEL },
    problems: [],
  });
});

it('檔名不分大小寫，和 Windows 一樣', () => {
  expect(cast({ claude: 'Avatar.VRM' })).toEqual({ casting: { ...everyone, claude: 'avatar.vrm' }, problems: [] });
});

it.each(['沒有這個.vrm', '../secret.vrm', '', 3, null])('指定的模型是 %j 時改用預設，並說明是哪一個', (model) => {
  const { casting, problems } = cast({ claude: 'avatar.vrm', codex: model });
  expect(casting).toEqual({ ...everyone, claude: 'avatar.vrm' });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain('codex');
});

it('程式的名稱打錯時會說', () => {
  const { casting, problems } = cast({ cluade: 'avatar.vrm' });
  expect(casting).toEqual(everyone);
  expect(problems).toEqual([expect.stringContaining('cluade')]);
});

it.each(['{ "claude": ', '[]', 'null', '"avatar.vrm"'])('設定檔的內容是 %s 時全部用預設，並說明', (text) => {
  const { casting, problems } = cast(text);
  expect(casting).toEqual(everyone);
  expect(problems).toHaveLength(1);
});

it('開頭有 BOM 也讀得懂', () => {
  expect(cast('\uFEFF{"claude":"avatar.vrm"}')).toEqual({ casting: { ...everyone, claude: 'avatar.vrm' }, problems: [] });
});

it('專案附的設定：每種程式各用自己的模型，而且檔案都在', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect(readCasting(path.join(import.meta.dirname, '..'))).toEqual({
      claude: 'claude_chibi.vrm',
      codex: 'gpt_chibi.vrm',
      antigravity: 'gemini_chibi.vrm',
    });
    // 檔案不存在時會改用預設的模型並警告，改檔名漏改設定就會在這裡發現
    expect(warn).not.toHaveBeenCalled();
    expect(existsSync(path.join(import.meta.dirname, '..', 'models', DEFAULT_MODEL))).toBe(true);
  } finally {
    warn.mockRestore();
  }
});

it('從專案資料夾讀；設定檔和模型都沒有時用預設', () => {
  const project = mkdtempSync(path.join(tmpdir(), 'vrm-permission-casting-'));
  try {
    expect(readCasting(project)).toEqual(everyone);
    mkdirSync(path.join(project, 'models'));
    writeFileSync(path.join(project, 'models', 'avatar.vrm'), '');
    writeFileSync(path.join(project, 'models.json'), '{"antigravity":"avatar.vrm"}');
    expect(readCasting(project)).toEqual({ ...everyone, antigravity: 'avatar.vrm' });
    // 測試模式指定模型時，不看設定檔
    expect(readCasting(project, 'avatar.vrm')).toEqual({ claude: 'avatar.vrm', codex: 'avatar.vrm', antigravity: 'avatar.vrm' });
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});
