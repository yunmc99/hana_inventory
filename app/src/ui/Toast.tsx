import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextButton } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

/** What can be pressed in the note, most often to take back what was just done. */
type Note = { text: string; action?: () => void; label: string };
type Show = (text: string, action?: () => void, label?: string) => void;
type Toast = { show: Show; lift: (height: number) => () => void; cover: () => () => void; note: Note | null; drop: () => void };
const Context = createContext<Toast>({ show: () => {}, lift: () => () => {}, cover: () => () => {}, note: null, drop: () => {} });
export const useToast = () => useContext(Context);

const Words = ({ note, drop, style }: { note: Note; drop: () => void; style: ViewStyle }) => (
  <View role="status" aria-live="polite" style={[styles.toast, style]}>
    <Txt tint={color.white} style={{ flex: 1 }}>{note.text}</Txt>
    {note.action && <TextButton tint={color.yellow} weight={700} underline={false} onPress={() => (drop(), note.action!())}>{note.label}</TextButton>}
  </View>
);

/** A panel lies over the whole page, notes included, so while one is open it shows the note itself. */
export function PanelNote() {
  const { note, drop, cover } = useToast();
  useEffect(cover, [cover]);
  return note && <Words note={note} drop={drop} style={{ marginHorizontal: 14, marginBottom: 12 }} />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const { bottom } = useSafeAreaInsets();
  const [panels, setPanels] = useState(0);
  const [footers, setFooters] = useState<{ height: number }[]>([]);
  const show = useCallback<Show>((text, action, label = '되돌리기') => setNote({ text, action, label }), []);
  /** A screen with buttons at the bottom lifts the note above them, and lets go with the function it gets back. */
  const lift = useCallback((height: number) => {
    const footer = { height };
    setFooters((all) => [...all, footer]);
    return () => setFooters((all) => all.filter((x) => x !== footer));
  }, []);
  const cover = useCallback(() => {
    setPanels((n) => n + 1);
    return () => setPanels((n) => n - 1);
  }, []);
  const drop = useCallback(() => setNote(null), []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), note.action ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [note]);
  return (
    <Context.Provider value={useMemo(() => ({ show, lift, cover, note, drop }), [show, lift, cover, note, drop])}>
      {children}
      {note && !panels && <Words note={note} drop={drop} style={{ position: 'absolute', left: 14, right: 14, zIndex: 6, bottom: footers.length ? footers.at(-1)!.height + 14 : bottom + 20 }} />}
    </Context.Provider>
  );
}

const styles = StyleSheet.create({
  toast: { minHeight: 58, paddingVertical: 6, paddingLeft: 20, paddingRight: 8, borderRadius: 18, backgroundColor: color.ink, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
