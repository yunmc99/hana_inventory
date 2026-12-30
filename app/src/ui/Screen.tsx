import type { ReactNode } from 'react';
import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '../api/session';
import { OFFLINE } from '../api/client';
import { MENU, Menu } from './Menu';
import { IconButton } from './Press';
import { color, MAX_WIDTH } from './theme';
import { Title, Txt } from './Txt';

/** Keeps the width of a phone on bigger screens. */
export const Frame = ({ children, back = color.white }: { children: ReactNode; back?: string }) => (
  <View style={[styles.outside, back !== 'transparent' && { backgroundColor: color.edge }]}>
    <View style={[styles.frame, { backgroundColor: back }]}>{children}</View>
  </View>
);

export function MenuButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const close = () => setOpen(false);
  return (
    <>
      <IconButton icon="menu" label="메뉴 열기" onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <Frame back="transparent">
          <Menu items={MENU.filter((m) => m.ready)} current={path} onClose={close} onGo={(href) => router.navigate(href)} />
        </Frame>
      </Modal>
    </>
  );
}

type HeaderProps = { title: string; size?: number; back?: { label: string; go: () => void }; right?: ReactNode; children?: ReactNode };

export function Header({ title, size = 30, back, right = <MenuButton />, children }: HeaderProps) {
  const { top } = useSafeAreaInsets();
  return (
    <View role="banner" style={{ paddingTop: top + 10, paddingBottom: 12, backgroundColor: color.white }}>
      <View style={[styles.bar, { paddingLeft: back ? 4 : 20 }]}>
        {back && <IconButton icon="back" label={back.label} onPress={back.go} />}
        <Title size={size} numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1 }}>{title}</Title>
        {right}
      </View>
      {children}
    </View>
  );
}

export function OfflineBand() {
  if (useOnline()) return null;
  return (
    <View role="status" aria-live="polite" style={styles.band}>
      <Txt size={16} weight={600} tint={color.warn}>{OFFLINE}</Txt>
    </View>
  );
}

/** A red line right under the header, where the person is already looking. */
export const Problem = ({ children }: { children: string | null | undefined }) =>
  children ? (
    <View role="alert" style={styles.band}>
      <Txt size={17} weight={600} tint={color.warn} line={1.45}>{children}</Txt>
    </View>
  ) : null;

const styles = StyleSheet.create({
  outside: { flex: 1, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, overflow: 'hidden' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingRight: 8, minHeight: 48 },
  band: { paddingVertical: 12, paddingHorizontal: 20, backgroundColor: color.warnGround },
});
