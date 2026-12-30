import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';
import { Modal, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { useFocusEffect, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '../api/session';
import { OFFLINE } from '../api/client';
import type { IconName } from './Icon';
import { MENU, Menu } from './Menu';
import { IconButton } from './Press';
import { color, MAX_WIDTH } from './theme';
import { useToast } from './Toast';
import { Title, Txt } from './Txt';

/** Keeps the width of a phone on bigger screens. */
export const Frame = ({ children, back = color.white }: { children: ReactNode; back?: string }) => (
  <View style={[styles.outside, back !== 'transparent' && { backgroundColor: color.edge }]}>
    <View style={[styles.frame, { backgroundColor: back }]}>{children}</View>
  </View>
);

export function MenuButton({ tint, style }: { tint?: string; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const close = () => setOpen(false);
  return (
    <>
      <IconButton icon="menu" label="메뉴 열기" tint={tint} onPress={() => setOpen(true)} style={style} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <Frame back="transparent">
          <Menu items={MENU.filter((m) => m.ready)} current={path} onClose={close} onGo={(href) => (href === '/' ? router.dismissTo(href) : router.navigate(href))} />
        </Frame>
      </Modal>
    </>
  );
}

type HeaderProps = { title: string; size?: number; /** A smaller line under the title. */ note?: string; back?: { label: string; go: () => void; icon?: IconName }; right?: ReactNode; children?: ReactNode };

export function Header({ title, size = 30, note, back, right = <MenuButton />, children }: HeaderProps) {
  const { top } = useSafeAreaInsets();
  return (
    <View role="banner" style={{ paddingTop: top + 10, paddingBottom: 12, backgroundColor: color.white }}>
      <View style={[styles.bar, { paddingLeft: back ? 4 : 20 }]}>
        {back && <IconButton icon={back.icon ?? 'back'} label={back.label} onPress={back.go} />}
        <View style={{ flex: 1 }}>
          <Title size={size} numberOfLines={1} adjustsFontSizeToFit>{title}</Title>
          {note !== undefined && <Txt size={16} tint={color.soft} numberOfLines={1}>{note}</Txt>}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

/** The buttons that stay at the bottom while the page above them moves. */
export function Footer({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const { lift } = useToast();
  const [height, setHeight] = useState(0);
  useFocusEffect(useCallback(() => lift(height), [lift, height]));
  return <View onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={[styles.footer, { paddingBottom: bottom + 18 }]}>{children}</View>;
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
  footer: { flexDirection: 'row', gap: 10, paddingTop: 12, paddingHorizontal: 16, backgroundColor: color.white, boxShadow: '0 -10px 24px rgba(29,43,42,0.08)' },
  band: { paddingVertical: 12, paddingHorizontal: 20, backgroundColor: color.warnGround },
});
