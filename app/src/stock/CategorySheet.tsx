import { type Art, ARTS } from '@hana/core';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ART_NAMES } from '../art/names';
import { ProductArt } from '../art/ProductArt';
import { Pill, Press } from '../ui/Press';
import { OfflineBand } from '../ui/Screen';
import { Shade } from '../ui/Shade';
import { Sheet } from '../ui/Sheet';
import { color, face } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

const COLUMNS = 6;
const ROWS = Array.from({ length: Math.ceil(ARTS.length / COLUMNS) }, (_, i) => ARTS.slice(i * COLUMNS, (i + 1) * COLUMNS));

type Form = { name: string; art: Art };
type Props = { title: string; first: Form; yes: string; onSave: (form: Form) => Promise<{ id: string }>; onDone: (made: Form & { id: string }) => void; onClose: () => void; children?: ReactNode };

export function CategorySheet({ title, first, yes, onSave, onDone, onClose, children }: Props) {
  const online = useOnline();
  const [form, setForm] = useState(first);
  const [blank, setBlank] = useState(false);
  const save = useAct(onSave, { quiet: true, done: ({ id }, saved) => onDone({ ...saved, id }) });
  const change = (part: Partial<Form>) => {
    setForm({ ...form, ...part });
    setBlank(false);
    save.reset();
  };
  const problem = blank ? '이름을 넣어 주세요' : save.error?.message;
  return (
    <Sheet label={title} onClose={onClose}>
      <Title size={25} style={{ marginBottom: 16 }}>{title}</Title>
      <View style={styles.name}>
        <Txt tint={color.muted} style={{ width: 52 }}>이름</Txt>
        <TextInput accessibilityLabel="카테고리 이름" placeholder="예: 건강식품" placeholderTextColor={color.muted} value={form.name} onChangeText={(name) => change({ name })} maxLength={30} maxFontSizeMultiplier={1.3} style={styles.input} />
      </View>
      {problem && <Txt role="alert" weight={600} tint={color.warn} style={{ marginTop: 10, marginHorizontal: 4 }}>{problem}</Txt>}
      <Title size={18} weight={700} style={{ marginTop: 18, marginBottom: 8 }}>그림 고르기</Title>
      <ScrollView role="radiogroup" aria-label="그림 고르기" style={{ maxHeight: 76 * 3.4, marginHorizontal: -20 }}>
        {ROWS.map((row) => (
          <View key={row[0]} style={{ flexDirection: 'row', paddingHorizontal: 8 }}>
            <View style={styles.air}><Shade height={12} /></View>
            {row.map((art) => (
              <Press key={art} accessibilityRole="radio" accessibilityLabel={ART_NAMES[art]} accessibilityState={{ checked: form.art === art }} aria-checked={form.art === art} onPress={() => change({ art })} style={{ flex: 1, height: 76 }}>
                <View style={{ height: 68, alignItems: 'center', justifyContent: 'flex-end' }}><ProductArt art={art} width={44} style={{ marginBottom: -1 }} /></View>
                <View style={{ height: 3, marginHorizontal: 5, backgroundColor: form.art === art ? color.ink : 'transparent' }} />
              </Press>
            ))}
            {Array.from({ length: COLUMNS - row.length }, (_, i) => <View key={i} style={{ flex: 1 }} />)}
          </View>
        ))}
      </ScrollView>
      <OfflineBand />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Pill tone="light" style={{ width: 112 }} onPress={onClose}>취소</Pill>
        <Pill style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={() => (form.name.trim() ? save.mutate({ ...form, name: form.name.trim() }) : setBlank(true))}>{yes}</Pill>
      </View>
      {children}
    </Sheet>
  );
}

/** Used on the stock screen and while adding a product. */
export const NewCategorySheet = ({ onCreated, onClose }: { onCreated: (made: Form & { id: string }) => void; onClose: () => void }) => (
  <CategorySheet title="새 카테고리" first={{ name: '', art: 'bag' }} yes="추가하기" onSave={(form) => api.write<{ id: string }>('POST', '/api/categories', form)} onDone={(made) => (onClose(), onCreated(made))} onClose={onClose} />
);

const styles = StyleSheet.create({
  name: { height: 56, paddingHorizontal: 18, borderRadius: 28, backgroundColor: color.air, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, height: 52, padding: 0, color: color.ink, fontFamily: face(700), fontSize: 20, letterSpacing: -0.6 },
  air: { position: 'absolute', top: 0, left: 0, right: 0, height: 68, backgroundColor: color.air },
});
