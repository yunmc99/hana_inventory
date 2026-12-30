import { boxText, countText } from '@hana/core';
import { useLayoutEffect, useRef } from 'react';
import { Platform, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import type { Count } from '../stock/useCount';
import { Press } from './Press';
import { color, face } from './theme';
import { Txt } from './Txt';

type Props = { count: Count; perBox: number | null; label?: string; autoFocus?: boolean; onDone?: () => void };

const cased = (perBox: number | null): perBox is number => perBox !== null && perBox > 1;

/** The buttons beside or under a count. */
export const stepsOf = (perBox: number | null) => [
  ...(cased(perBox) ? [{ by: -perBox, text: '−1박스', name: '1박스 빼기' }] : []),
  { by: -1, text: '−1', name: '1개 빼기' },
  { by: 1, text: '+1', name: '1개 더하기' },
  ...(cased(perBox) ? [{ by: perBox, text: '+1박스', name: '1박스 더하기' }] : []),
];

/** A count in cases: "1박스 4개, 1박스에 8개". Empty when nobody knows how many a case holds. */
export const casesText = (n: number | null, perBox: number | null) => (cased(perBox) ? [n === null ? '' : boxText(n, perBox), `1박스에 ${countText(perBox)}개`].filter(Boolean).join(', ') : '');

/** A large count that can be typed, or moved by one piece or one case. */
export function CountBox({ count, perBox, label = '지금 개수', autoFocus, onDone }: Props) {
  const input = useRef<TextInputInstance>(null);
  // A fresh number can arrive while the box is in use. It stays selected as a whole, or what is typed would go behind it: 55 and 40 make 5,540.
  useLayoutEffect(() => {
    const box = input.current;
    if (count.touched || !box?.isFocused()) return;
    if (Platform.OS === 'web') (box as unknown as HTMLInputElement).select();
    else box.setSelection(0, count.text.length);
  }, [count.text]);
  const box = casesText(count.n, perBox) || '1박스에 몇 개인지 몰라요';
  const words = count.n !== null ? box : count.touched ? '개수를 넣어 주세요' : `아직 안 셌어요, ${box}`;
  return (
    <View>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        value={count.text}
        onChangeText={count.type}
        inputMode="numeric"
        selectTextOnFocus
        autoFocus={autoFocus}
        maxLength={9}
        maxFontSizeMultiplier={1.1}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={onDone}
        style={styles.input}
      />
      <Txt role={count.problem ? 'alert' : undefined} center tint={count.problem ? color.warn : color.muted} weight={count.problem ? 600 : 500} style={{ marginTop: 10, marginBottom: 14 }}>
        {count.problem ?? words}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {stepsOf(perBox).map((s) => (
          <Press key={s.name} accessibilityLabel={s.name} onPress={() => count.add(s.by)} style={[styles.step, { flex: Math.abs(s.by) === 1 ? 1 : 1.35 }]}>
            <Txt size={19} weight={700}>{s.text}</Txt>
          </Press>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { height: 76, padding: 0, borderBottomWidth: 3, borderBottomColor: color.ink, color: color.ink, textAlign: 'center', fontFamily: face(700), fontSize: 60, letterSpacing: -2.4 },
  step: { height: 58, borderRadius: 20, backgroundColor: color.air, alignItems: 'center', justifyContent: 'center' },
});
