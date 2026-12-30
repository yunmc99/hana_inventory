import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Pill } from './Press';
import { OfflineBand } from './Screen';
import { Sheet } from './Sheet';
import { color } from './theme';
import { Title, Txt } from './Txt';

type Props = { title: string; children?: ReactNode; yes: string; no?: string | null; tone?: 'dark' | 'warn'; busy?: boolean; disabled?: boolean; onYes: () => void; onClose: () => void };

/** Asks once more before something happens. `no={null}` leaves one wide button. What is long scrolls, so the buttons stay on a small screen. */
export const Ask = ({ title, children, yes, no = '취소', tone, busy, disabled, onYes, onClose }: Props) => (
  <Sheet label={title} onClose={onClose}>
    <Title size={25} style={{ marginBottom: 8 }}>{title}</Title>
    <ScrollView style={{ flexGrow: 0, flexShrink: 1, marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
      {typeof children === 'string' ? <Txt size={18} tint={color.soft} line={1.55}>{children}</Txt> : children}
    </ScrollView>
    <View style={{ marginTop: 12, marginHorizontal: -20 }}><OfflineBand /></View>
    <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
      {no !== null && <Pill tone="light" onPress={onClose} style={{ width: 112 }}>{no}</Pill>}
      <Pill tone={tone} busy={busy} disabled={disabled} onPress={onYes} style={{ flex: 1 }}>{yes}</Pill>
    </View>
  </Sheet>
);
