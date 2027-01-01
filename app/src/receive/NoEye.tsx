import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pill } from '../ui/Press';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { Page } from './drawings';

type Props = { title: string; reason: string; hint: string; disabled?: boolean; onPick: () => void; allow?: { name: string; go: () => void } };

/** Without a camera, photos that were taken before can be used. The photos so far and "다 찍음" are below it. */
export function NoEye({ title, reason, hint, disabled, onPick, allow }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: top + 76, paddingBottom: bottom + 28 + 84 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 12 }}>
        <View style={{ opacity: 0.5 }}><Page width={96} /></View>
        <Title size={25} tint={color.white} center style={{ marginTop: 22 }}>{title}</Title>
        <Txt size={18} tint={color.white} center line={1.55} style={{ marginTop: 8 }}>{reason}</Txt>
        <View style={{ gap: 10, marginTop: 20 }}>
          {allow && <Pill tone="white" disabled={disabled} onPress={allow.go} style={{ paddingHorizontal: 30 }}>{allow.name}</Pill>}
          <Pill tone={allow ? 'dark' : 'white'} disabled={disabled} onPress={onPick} style={{ paddingHorizontal: 30 }}>사진 고르기</Pill>
        </View>
      </ScrollView>
      <Txt role="status" aria-live="polite" size={18} weight={700} tint={color.white} center style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14 }}>{hint}</Txt>
    </View>
  );
}
