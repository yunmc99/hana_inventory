import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useOnline } from '../api/session';
import { Pill, TextButton } from '../ui/Press';
import { Sheet } from '../ui/Sheet';
import { color, face } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

type Props = { busy: boolean; problem: string | null; onFind: (code: string) => void; onNew: () => void; onClose: () => void };

/** For a barcode that is torn, or a phone without a camera. */
export function TypeCode({ busy, problem, onFind, onNew, onClose }: Props) {
  const online = useOnline();
  const [text, setText] = useState('');
  const code = text.trim();
  const ready = online && !!code;
  return (
    <Sheet label="번호 직접 입력" onClose={onClose}>
      <Title size={25} style={{ marginBottom: 16 }}>바코드 아래 번호를 적어 주세요</Title>
      <TextInput
        accessibilityLabel="바코드 번호"
        value={text}
        onChangeText={setText}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        inputMode="numeric"
        returnKeyType="search"
        maxLength={48}
        maxFontSizeMultiplier={1.2}
        onSubmitEditing={() => ready && onFind(code)}
        style={styles.input}
      />
      {problem && <Txt role="alert" weight={600} tint={color.warn} style={{ marginTop: 10, marginHorizontal: 4 }}>{problem}</Txt>}
      <Pill height={60} busy={busy} disabled={!ready} onPress={() => onFind(code)} style={{ marginTop: 16 }}>찾기</Pill>
      <View style={{ alignItems: 'center', marginTop: 10 }}><TextButton onPress={onNew}>바코드 없는 상품 등록</TextButton></View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  input: { height: 64, paddingHorizontal: 22, borderRadius: 32, backgroundColor: color.air, color: color.ink, fontFamily: face(700), fontSize: 24, letterSpacing: 0 },
});
