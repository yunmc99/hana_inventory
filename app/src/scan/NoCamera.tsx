import { StyleSheet, View } from 'react-native';
import { Pill } from '../ui/Press';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { Barcode } from './Barcode';
import { Controls } from './Controls';

type Props = { title: string; reason: string; onType: () => void; onBare?: () => void; allow?: { name: string; go: () => void } };

export const NoCamera = ({ title, reason, onType, onBare, allow }: Props) => (
  <>
    <View style={styles.middle}>
      <Barcode tint="rgba(255,255,255,0.28)" width={210} height={96} />
      <Title size={25} tint={color.white} center style={{ marginTop: 30 }}>{title}</Title>
      <Txt size={18} tint={color.white} center line={1.55} style={{ marginTop: 8 }}>{reason}</Txt>
      {allow && <Pill tone="white" onPress={allow.go} style={{ marginTop: 24, paddingHorizontal: 30 }}>{allow.name}</Pill>}
    </View>
    <Controls onType={onType} onBare={onBare} />
  </>
);

const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 90 },
});
