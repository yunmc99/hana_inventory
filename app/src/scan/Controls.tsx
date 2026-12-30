import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, Pill } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';

type Props = { hint?: string; onType: () => void; /** For goods without a barcode, while they are added to a shelf. */ onBare?: () => void; torch?: { on: boolean; toggle: () => void } };

/** What can be pressed under the camera. */
export function Controls({ hint, onType, onBare, torch }: Props) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.bottom, { paddingBottom: bottom + 24 }]}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#100C08" stopOpacity={0} />
            <Stop offset="0.62" stopColor="#100C08" stopOpacity={0.78} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#floor)" />
      </Svg>
      {hint && <Txt size={19} weight={700} tint={color.white} center style={{ marginBottom: 18 }}>{hint}</Txt>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pill tone="white" onPress={onType} style={{ flex: 1 }}>번호 직접 입력</Pill>
        {onBare && <Pill tone="white" onPress={onBare} style={{ flex: 1 }}>바코드 없음</Pill>}
        {torch && <IconButton icon="flash" label={torch.on ? '불 끄기' : '불 켜기'} tint={torch.on ? color.ink : color.white} onPress={torch.toggle} style={[styles.torch, torch.on && { backgroundColor: color.yellow }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 90, paddingHorizontal: 16 },
  torch: { width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(255,255,255,0.22)' },
});
