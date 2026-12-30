import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AboveKeys } from './AboveKeys';
import { Press } from './Press';
import { Frame } from './Screen';
import { color } from './theme';
import { PanelNote } from './Toast';

/** A panel from the bottom. A press beside it, or the phone's back button, closes it. */
export function Sheet({ label, onClose, children, pad = true }: { label: string; onClose: () => void; children: ReactNode; pad?: boolean }) {
  const { bottom, top } = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Frame back="transparent">
        <AboveKeys style={styles.veil}>
          <Press accessibilityLabel="닫기" onPress={onClose} style={{ flex: 1, minHeight: top + 24 }} />
          <PanelNote />
          <View role="dialog" aria-label={label} style={[styles.sheet, { paddingBottom: bottom }]}>
            <View style={[{ flexShrink: 1 }, pad && styles.pad]}>{children}</View>
          </View>
        </AboveKeys>
      </Frame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  veil: { backgroundColor: color.veil },
  sheet: { flexShrink: 1, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', backgroundColor: color.white },
  pad: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: 22 },
});
