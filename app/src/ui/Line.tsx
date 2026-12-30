import { type ReactNode, type Ref, useRef } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, type TextInputProps } from 'react-native';
import { color, face } from './theme';
import { Txt } from './Txt';

type Props = TextInputProps & { label: string; /** Read aloud when it differs from the label. */ name?: string; labelWidth?: number; right?: ReactNode; ref?: Ref<TextInputInstance> };

/** One line of a form: what it is on the left, what was typed on the right. The whole line can be pressed. */
export function Line({ label, name = label, labelWidth = 82, right, ref, style, ...input }: Props) {
  const own = useRef<TextInputInstance>(null);
  return (
    <Pressable accessible={false} tabIndex={-1} onPress={() => own.current?.focus()} style={styles.line}>
      <Txt tint={color.muted} style={{ width: labelWidth }}>{label}</Txt>
      <TextInput
        ref={(node) => {
          own.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        accessibilityLabel={name}
        maxFontSizeMultiplier={1.3}
        placeholderTextColor={color.off}
        {...input}
        style={[styles.input, style]}
      />
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { minHeight: 60, paddingLeft: 20, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, height: 52, padding: 0, color: color.ink, fontFamily: face(700), fontSize: 19, letterSpacing: -0.5 },
});
