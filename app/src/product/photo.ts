import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from '../api/session';

const SIDE = 1000;

/** Takes or picks one photo and makes it small, so it also goes up over a slow connection. Null when the person changed their mind. */
export async function takePhoto(from: 'camera' | 'album'): Promise<string | null> {
  if (from === 'camera' && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('사진을 찍으려면 설정에서 카메라를 허용해 주세요.');
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };
  const picked = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  const photo = picked.assets?.[0];
  if (!photo) return null;
  const edit = ImageManipulator.manipulate(photo.uri);
  if (Math.max(photo.width, photo.height) > SIDE) edit.resize(photo.width > photo.height ? { width: SIDE } : { height: SIDE });
  const image = await edit.renderAsync();
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
}

export async function sendPhoto(productId: string, uri: string) {
  const form = new FormData();
  // A phone reads the file itself from this description; a browser needs the bytes.
  const file = Platform.OS === 'web' ? await (await fetch(uri)).blob() : ({ uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);
  if (Platform.OS === 'web') form.append('photo', file, 'photo.jpg');
  else form.append('photo', file);
  return api.upload<{ photoId: string }>(`/api/products/${productId}/photo`, form);
}
