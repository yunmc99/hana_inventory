import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextButton } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

type Note = { text: string; undo?: () => void };
type Show = (text: string, undo?: () => void) => void;
const Context = createContext<{ show: Show; lift: (height: number) => () => void }>({ show: () => {}, lift: () => () => {} });
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const { bottom } = useSafeAreaInsets();
  const [footers, setFooters] = useState<{ height: number }[]>([]);
  const show = useCallback<Show>((text, undo) => setNote({ text, undo }), []);
  /** A screen with buttons at the bottom lifts the note above them, and lets go with the function it gets back. */
  const lift = useCallback((height: number) => {
    const footer = { height };
    setFooters((all) => [...all, footer]);
    return () => setFooters((all) => all.filter((x) => x !== footer));
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), note.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [note]);
  return (
    <Context.Provider value={useMemo(() => ({ show, lift }), [show, lift])}>
      {children}
      {note && (
        <View role="status" aria-live="polite" style={[styles.toast, { bottom: footers.length ? footers.at(-1)!.height + 14 : bottom + 20 }]}>
          <Txt tint={color.white} style={{ flex: 1 }}>{note.text}</Txt>
          {note.undo && <TextButton tint={color.yellow} weight={700} underline={false} onPress={() => (setNote(null), note.undo!())}>되돌리기</TextButton>}
        </View>
      )}
    </Context.Provider>
  );
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: 14, right: 14, zIndex: 6, minHeight: 58, paddingVertical: 6, paddingLeft: 20, paddingRight: 8, borderRadius: 18, backgroundColor: color.ink, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
