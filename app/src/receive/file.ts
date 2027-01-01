import type { PdfAdded, PhotoAdded } from '@hana/core';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from '../api/session';
import { shrink } from '../photo/shrink';

/** The shorter side of a page. The server keeps no more than this, and with less the small print is lost. */
const SIDE = 2600;

/** Opens the phone's own camera, which a browser can do as well. Null when the person changed their mind. */
export async function shootPage(): Promise<string | null> {
  const taken = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], cameraType: ImagePicker.CameraType.back, quality: 1 });
  return taken.assets?.[0]?.uri ?? null;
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
  const uri = await shrink(raw, { short: SIDE }, 0.9);
  return { uri, photo: await send<PhotoAdded>('/api/photos', 'photo', uri, 'page.jpg', 'image/jpeg') };
}
export const sendPdf = (uri: string) => send<PdfAdded>('/api/pdfs', 'pdf', uri, 'invoice.pdf', 'application/pdf');
