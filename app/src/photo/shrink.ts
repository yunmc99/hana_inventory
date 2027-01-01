import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { type Limit, scaleFor } from './scale';

/** Turns a photo upright, makes it a JPEG and no bigger than it is needed. */
export async function shrink(uri: string, limit: Limit, quality: number): Promise<string> {
  const first = await ImageManipulator.manipulate(uri).renderAsync();
  const scale = scaleFor(first.width, first.height, limit);
  const edit = ImageManipulator.manipulate(first);
  if (scale < 1) edit.resize({ width: Math.round(first.width * scale), height: Math.round(first.height * scale) });
  return (await (await edit.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: quality })).uri;
}
