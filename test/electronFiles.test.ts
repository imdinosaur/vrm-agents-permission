import { readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { expect, it } from 'vitest';
import { fileFor, modelsIn } from '../electron/pageFiles';

/** Electron 直接執行這些檔案，只會拿掉型別；enum、建構子的參數屬性這類寫法型別檢查會過，執行時才壞。 */
const files = ['electron', 'shared'].flatMap((folder) =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `${folder}/${name}`),
);

it.each(files)('%s 拿掉型別就能執行', (file) => {
  expect(() => stripTypeScriptTypes(readFileSync(file, 'utf8'))).not.toThrow();
});

it('網頁讀得到打包好的檔案和模型，讀不到其他地方', () => {
  const project = path.resolve('/project');
  expect(fileFor('/index.html', project)).toBe(path.join(project, 'dist', 'index.html'));
  expect(fileFor('/models/%E8%A7%92%E8%89%B2.vrm', project)).toBe(path.join(project, 'models', '角色.vrm'));
  for (const outside of ['/..%2Fpackage.json', '/models/..%2F..%2Fsecret', '/models/..%5C..%5Csecret']) {
    expect(fileFor(outside, project)).toBeNull();
  }
});

it('模型照名稱和編號排，其他檔案不算', () => {
  expect(modelsIn(['avatar-10.vrm', 'avatar-2.VRM', 'readme.txt', 'avatar.vrm'])).toEqual(['avatar.vrm', 'avatar-2.VRM', 'avatar-10.vrm']);
});
