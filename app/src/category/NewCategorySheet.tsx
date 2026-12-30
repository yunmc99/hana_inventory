import type { Art } from '@hana/core';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Pill } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color, face } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { ArtGrid } from './ArtGrid';

type Form = { name: string; art: Art };
type Props = { onCreated: (made: Form & { id: string }) => void; onClose: () => void };

/** Used on the stock screen, among the categories, and wherever one is chosen. */
export function NewCategorySheet({ onCreated, onClose }: Props) {
  const online = useOnline();
  const [form, setForm] = useState<Form>({ name: '', art: 'bag' });
  const [blank, setBlank] = useState(false);
  const save = useAct((made: Form) => api.write<{ id: string }>('POST', '/api/categories', made), { quiet: true, done: ({ id }, made) => (onClose(), onCreated({ ...made, id })) });
  const change = (part: Partial<Form>) => {
    setForm({ ...form, ...part });
    setBlank(false);
    save.reset();
  };
  const problem = blank ? '이름을 넣어 주세요' : save.error?.message;
  return (
    <Sheet label="새 카테고리" onClose={onClose}>
      <Title size={25} style={{ marginBottom: 16 }}>새 카테고리</Title>
      <View style={styles.name}>
        <Txt tint={color.muted} style={{ width: 52 }}>이름</Txt>
        <TextInput accessibilityLabel="카테고리 이름" placeholder="예: 건강식품" placeholderTextColor={color.muted} value={form.name} onChangeText={(name) => change({ name })} maxLength={30} maxFontSizeMultiplier={1.3} style={styles.input} />
      </View>
      {problem && <Txt role="alert" weight={600} tint={color.warn} style={{ marginTop: 10, marginHorizontal: 4 }}>{problem}</Txt>}
      <Title size={18} weight={700} style={{ marginTop: 18, marginBottom: 8 }}>그림 고르기</Title>
      <ArtGrid art={form.art} onPick={(art) => change({ art })} />
      <OfflineBand />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Pill tone="light" style={{ width: 112 }} onPress={onClose}>취소</Pill>
        <Pill style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={() => (form.name.trim() ? save.mutate({ ...form, name: form.name.trim() }) : setBlank(true))}>추가하기</Pill>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  name: { height: 56, paddingHorizontal: 18, borderRadius: 28, backgroundColor: color.air, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, height: 52, padding: 0, color: color.ink, fontFamily: face(700), fontSize: 20, letterSpacing: -0.6 },
});
