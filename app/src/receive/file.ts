import type { PdfAdded, PhotoAdded } from '@hana/core';
import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from '../api/session';

/** The shorter side of a page. The server keeps no more than this, and with less the small print is lost. */
const SIDE = 2600;

/** Turns a photo upright, makes it a JPEG and no bigger than it is needed. */
export async function pagePhoto(uri: string): Promise<string> {
  const first = await ImageManipulator.manipulate(uri).renderAsync();
  const edit = ImageManipulator.manipulate(first);
  if (Math.min(first.width, first.height) > SIDE) edit.resize(first.width < first.height ? { width: SIDE } : { height: SIDE });
  return (await (await edit.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.9 })).uri;
}

/** Photos of an invoice that were taken before. Empty when the person changed their mind. */
export async function pickPhotos(many: boolean): Promise<string[]> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: many, orderedSelection: true, quality: 1 });
  return picked.assets?.map((a) => a.uri) ?? [];
}

export async function pickPdf(): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  return picked.assets?.[0]?.uri ?? null;
}

async function send<T>(url: string, field: string, uri: string, name: string, type: string): Promise<T> {
  const form = new FormData();
  // A phone reads the file itself from this description; a browser needs the bytes.
  if (Platform.OS === 'web') form.append(field, await (await fetch(uri)).blob(), name);
  else form.append(field, { uri, name, type } as unknown as Blob);
  return api.upload<T>(url, form);
}

/** `uri` is the photo as the server has it: upright. */
export async function sendPage(raw: string): Promise<{ photo: PhotoAdded; uri: string }> {
  const uri = await pagePhoto(raw);
  return { uri, photo: await send<PhotoAdded>('/api/photos', 'photo', uri, 'page.jpg', 'image/jpeg') };
}
export const sendPdf = (uri: string) => send<PdfAdded>('/api/pdfs', 'pdf', uri, 'invoice.pdf', 'application/pdf');
