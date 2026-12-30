import type { Ref } from 'react';
import { StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import type { Count } from '../stock/useCount';
import { stepsOf } from '../ui/CountBox';
import { Press } from '../ui/Press';
import { color, face } from '../ui/theme';
import { Txt } from '../ui/Txt';

type Props = { count: Count; perBox: number | null; onType: (text: string) => void; onStep: (by: number) => void; onDone: () => void; ref: Ref<TextInputInstance> };

/** The count box in one line, so the list above keeps its room while the keyboard is open. */
export function CountBar({ count, perBox, onType, onStep, onDone, ref }: Props) {
  const steps = stepsOf(perBox);
  const step = (s: (typeof steps)[number]) => {
    const big = Math.abs(s.by) !== 1;
    return (
      <Press key={s.name} accessibilityLabel={s.name} onPress={() => onStep(s.by)} style={[styles.step, { width: big ? 56 : 48 }]}>
        <Txt weight={700} line={1.15} center>{big ? s.text.replace('박스', '\n박스') : s.text}</Txt>
      </Press>
    );
  };
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
      {steps.filter((s) => s.by < 0).map(step)}
      <TextInput
        ref={ref}
        accessibilityLabel="센 개수"
        placeholder="개수"
        placeholderTextColor={color.off}
        value={count.text}
        onChangeText={onType}
        inputMode="numeric"
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={onDone}
        maxLength={9}
        maxFontSizeMultiplier={1.1}
        style={styles.input}
      />
      {steps.filter((s) => s.by > 0).map(step)}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { height: 58, borderRadius: 18, backgroundColor: color.air, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minWidth: 0, height: 58, padding: 0, borderRadius: 18, borderWidth: 2, borderColor: color.ink, color: color.ink, textAlign: 'center', fontFamily: face(700), fontSize: 30, letterSpacing: -1.2 },
});
