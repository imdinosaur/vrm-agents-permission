/** 畫面上的角色不大，貼圖再大也看不出差別，記憶體卻要多好幾倍。 */
const MAX_SIZE = 2048;

/** 和直接傳原圖一樣，不更動顏色；透明處的顏色也要留著，邊緣才不會變黑。 */
const UNTOUCHED = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;

export type Picture = ImageBitmap | HTMLImageElement;

/**
 * 最長邊超過上限時換成縮小的圖，原本的就放掉；沒超過就還是原來那張。
 * 品質要用 low：Firefox 用其他品質縮小時會弄錯透明度，透明的地方變成半透明。
 * low 只看相鄰的幾個像素，所以一次最多縮一半，才不會漏掉細節。
 */
export async function withinLimit(picture: Picture): Promise<Picture> {
  const longest = Math.max(picture.width, picture.height);
  if (longest <= MAX_SIZE) return picture;
  const scale = Math.max(MAX_SIZE / longest, 0.5);
  const smaller = await createImageBitmap(picture, {
    ...UNTOUCHED,
    resizeWidth: Math.max(1, Math.round(picture.width * scale)),
    resizeHeight: Math.max(1, Math.round(picture.height * scale)),
    resizeQuality: 'low',
  });
  if (picture instanceof ImageBitmap) picture.close();
  return withinLimit(smaller);
}

/** 下載、解碼一張圖，太大的順便縮小。 */
export async function fetchPicture(url: string): Promise<Picture> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`讀不到圖片（${response.status}）：${url}`);
  return withinLimit(await createImageBitmap(await response.blob(), UNTOUCHED));
}
