import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextButton } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

type Note = { text: string; undo?: () => void };
const Context = createContext<{ show: (text: string, undo?: () => void) => void }>({ show: () => {} });
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const { bottom } = useSafeAreaInsets();
  const show = useCallback((text: string, undo?: () => void) => setNote({ text, undo }), []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), note.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [note]);
  return (
    <Context.Provider value={useMemo(() => ({ show }), [show])}>
      {children}
      {note && (
        <View role="status" aria-live="polite" style={[styles.toast, { bottom: bottom + 20 }]}>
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
