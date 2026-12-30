import { type LineView, MAX_COUNT, parseCount, qtyText, ro, yeyo } from '@hana/core';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useOnline } from '../api/session';
import { Pill, Press, TextButton } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { color, face } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { nameOf } from './questions';
import { came, gotNote } from './rows';

type Props = { line: LineView; onSave: (got: number) => void; /** Shown while the invoice can still be put right. */ onWrong?: () => void; onOther?: () => void; onClose: () => void };

/** How much really came. */
export function GotSheet({ line, onSave, onWrong, onOther, onClose }: Props) {
  const online = useOnline();
  const start = came(line);
  const [text, setText] = useState(start === null ? '' : String(start));
  const got = parseCount(text);
  // Something sold by weight is counted in pieces.
  const unit = line.unit === 'box' ? 'box' : 'each';
  const [one, many] = unit === 'box' ? ['1박스', '몇 박스'] : ['1개', '몇 개'];
  const step = (by: number, sign: string, what: string) => {
    const next = (got ?? 0) + by;
    const off = next < 0 || next > MAX_COUNT;
    return (
      <Press accessibilityLabel={`${one} ${what}`} accessibilityState={{ disabled: off }} disabled={off} onPress={() => setText(String(next))} style={[styles.step, off && { opacity: 0.45 }]}>
        <Txt size={34} weight={600} line={1.1}>{sign}</Txt>
      </Press>
    );
  };
  return (
    <View style={{ paddingTop: 22, paddingHorizontal: 20, paddingBottom: 22 }}>
      <Title size={25}>{`${nameOf(line)}, ${many} 왔어요?`}</Title>
      <Txt size={18} tint={color.soft} line={1.55} style={{ marginTop: 4 }}>{`invoice에는 ${yeyo(qtyText(line.qty!, line.unit!))}.`}</Txt>
      <View style={styles.count}>
        {step(-1, '−', '빼기')}
        <View style={styles.middle}>
          <TextInput accessibilityLabel={`온 ${unit === 'box' ? '박스' : '개수'}`} value={text} onChangeText={setText} inputMode="numeric" selectTextOnFocus maxLength={7} maxFontSizeMultiplier={1.1} placeholder="0" placeholderTextColor={color.off} style={[styles.input, { width: 8 + 29 * Math.max(1, text.length) }]} />
          <Txt size={22} weight={700}>{unit === 'box' ? '박스' : '개'}</Txt>
        </View>
        {step(1, '+', '더하기')}
      </View>
      <View aria-live="polite" style={styles.note}><Txt size={18} weight={600} center line={1.45}>{got === null ? '온 개수를 넣어 주세요' : gotNote(line, got)}</Txt></View>
      <View style={{ marginHorizontal: -20 }}><OfflineBand /></View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Pill tone="light" height={60} onPress={onClose} style={{ width: 112 }}>취소</Pill>
        <Pill height={60} disabled={!online || got === null} onPress={() => onSave(got!)} style={{ flex: 1 }}>{got === 0 ? '안 옴으로 저장' : `${ro(qtyText(got ?? 0, unit))} 저장`}</Pill>
      </View>
      {(onWrong || onOther) && (
        <View style={styles.links}>
          {onWrong && <TextButton onPress={onWrong}>앱이 invoice를 잘못 읽었어요</TextButton>}
          {onOther && <TextButton onPress={onOther}>이 상품이 아니에요</TextButton>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  count: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 18 },
  step: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: color.air },
  middle: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4 },
  input: { minWidth: 0, height: 72, padding: 0, textAlign: 'center', color: color.ink, fontFamily: face(800), fontSize: 46, letterSpacing: -1.8 },
  note: { minHeight: 54, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: color.air },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 8, marginBottom: -10 },
});
