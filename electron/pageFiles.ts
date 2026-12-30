import path from 'node:path';

/** 網頁要的檔案在哪裡：/models/ 底下是使用者放的模型，其他是打包好的網頁。跑到資料夾外面的是 null。 */
export function fileFor(pathname: string, project: string): string | null {
  const wanted = decodeURIComponent(pathname);
  const root = path.join(project, wanted.startsWith('/models/') ? 'models' : 'dist');
  const file = path.join(root, wanted.replace(/^\/models\//, '/'));
  return file.startsWith(root + path.sep) ? file : null;
}

/** 資料夾裡的模型，照名稱排：avatar、avatar-2、avatar-10。 */
export function modelsIn(files: readonly string[]): string[] {
  const nameOf = (file: string) => path.parse(file).name;
  return files
    .filter((file) => /\.vrm$/i.test(file))
    .toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), 'en', { numeric: true }));
}
