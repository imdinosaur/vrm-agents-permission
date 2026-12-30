/** 一段工作最多連續做這麼久（毫秒）；一格只有 16 毫秒，還要留時間畫圖。 */
const SLICE_MS = 6;

/** 讓出時間，瀏覽器可以先畫下一格、處理點擊。 */
export const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** 把很長的工作切成小段：每做完一小件就 await 一次，累積夠久才會真的停下來讓畫面先走。 */
export function inSlices(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < SLICE_MS) return;
    await nextTask();
    since = performance.now();
  };
}
