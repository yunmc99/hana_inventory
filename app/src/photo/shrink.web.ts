import { type Limit, scaleFor } from './scale';

/** Draws the photo small at once. An iPhone's browser shows nothing of a photo that is drawn in its full size first. */
export async function shrink(uri: string, limit: Limit, quality: number): Promise<string> {
  const image = new Image();
  await new Promise((done, failed) => {
    image.onload = done;
    image.onerror = () => failed(new Error('이 사진은 열 수 없어요. 다시 찍거나 다른 사진을 골라 주세요.'));
    image.src = uri;
  });
  const scale = scaleFor(image.naturalWidth, image.naturalHeight, limit);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale)];
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
  if (!made) throw new Error('사진을 줄이지 못했어요. 다시 찍어 주세요.');
  return URL.createObjectURL(made);
}
