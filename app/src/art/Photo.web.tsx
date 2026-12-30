import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import { api } from '../api/session';
import type { PhotoProps } from './Photo';

/** A photo never changes, so each one is fetched once while the page is open. */
const kept = new Map<string, Promise<string>>();

function load(id: string): Promise<string> {
  const { uri, headers } = api.file(id);
  const url = fetch(uri, { headers }).then(async (res) => {
    if (!res.ok) throw new Error(`Photo ${id}: ${res.status}`);
    return URL.createObjectURL(await res.blob());
  });
  url.catch(() => kept.delete(id));
  return url;
}

/** A browser cannot send the login with an <img>, so the photo is fetched first. */
export function Photo({ id, uri, label, style }: PhotoProps) {
  const [url, setUrl] = useState(uri);
  useEffect(() => {
    setUrl(uri);
    if (uri || !id) return;
    let here = true;
    if (!kept.has(id)) kept.set(id, load(id));
    kept.get(id)!.then((found) => here && setUrl(found), () => {});
    return () => {
      here = false;
    };
  }, [id, uri]);
  return (
    <View role="img" aria-label={label} style={[style as ViewStyle, { overflow: 'hidden' }]}>{url && <Image source={{ uri: url }} style={StyleSheet.absoluteFill} />}</View>
  );
}
