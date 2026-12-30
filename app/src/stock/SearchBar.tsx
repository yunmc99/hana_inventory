import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Icon } from '../ui/Icon';
import { IconButton, Press } from '../ui/Press';
import { color, face } from '../ui/theme';

type Props = { value: string; onChange: (text: string) => void; label?: string; placeholder?: string; right?: ReactNode; autoFocus?: boolean };

export const SearchBar = ({ value, onChange, label = '상품 찾기', placeholder = '상품 이름, 바코드', right, autoFocus }: Props) => (
  <View style={{ flexDirection: 'row', gap: 10, paddingTop: 8, paddingHorizontal: 16 }}>
    <View style={styles.box}>
      <Icon name="search" size={24} />
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={color.muted}
        value={value}
        onChangeText={onChange}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        inputMode="search"
        returnKeyType="search"
        maxFontSizeMultiplier={1.3}
        style={styles.input}
      />
      {!!value && <IconButton icon="close" size={20} label="지우기" onPress={() => onChange('')} style={{ width: 44, height: 44 }} />}
    </View>
    {right}
  </View>
);

export function ScanButton() {
  const router = useRouter();
  return (
    <Press accessibilityLabel="스캔" onPress={() => router.navigate('/scan')} style={styles.scan}>
      <Icon name="scan" size={24} tint={color.white} />
    </Press>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, minWidth: 0, height: 54, paddingLeft: 16, paddingRight: 4, borderRadius: 27, backgroundColor: color.air, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minWidth: 0, height: 48, padding: 0, color: color.ink, fontFamily: face(500), fontSize: 19, letterSpacing: -0.4 },
  scan: { width: 54, height: 54, borderRadius: 27, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
});
