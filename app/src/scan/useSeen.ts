import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { isLeftover, outline, pickCode, type Point, type Seen } from './pickCode';

/** The camera reads barcodes one at a time, so wait a moment to see which others are in the picture. */
const GATHER = 250;

/** Of all barcodes the camera tells about, passes on the one the person means, once. */
export function useSeen(active: boolean, onCode: (code: string) => void) {
  const [view, setView] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState<Point[]>([]);
  const seen = useRef<Seen[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef<{ code: string; seen: number } | null>(null);

  useEffect(() => {
    if (!active) return;
    setBox([]);
    if (last.current) last.current.seen = Date.now();
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      seen.current = [];
    };
  }, [active]);

  const see = (one: Seen) => {
    const now = Date.now();
    if (isLeftover(one.data, last.current, now)) {
      last.current!.seen = now;
      return;
    }
    seen.current = [...seen.current.filter((s) => s.data !== one.data), one];
    timer.current ??= setTimeout(() => {
      const best = pickCode(seen.current, view)!;
      last.current = { code: best.data, seen: Date.now() };
      setBox(outline(best.corners));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onCode(best.data);
    }, GATHER);
  };
  return { view, box, see, onLayout: (e: LayoutChangeEvent) => setView(e.nativeEvent.layout) };
}
