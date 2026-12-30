import { type Category, type CategoryPatch, countText, type Place, ro, type TidyResult } from '@hana/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useAct, useUndo } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductArt } from '../art/ProductArt';
import { Top } from '../product/Top';
import { AboveKeys } from '../ui/AboveKeys';
import { Icon } from '../ui/Icon';
import { Line } from '../ui/Line';
import { Pill, Press, TextButton } from '../ui/Press';
import { Footer, OfflineBand, Problem } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { color, face } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';
import { useForm } from '../ui/useForm';
import { ArtGrid } from './ArtGrid';
import { addSub, type Form, formOf, isNew, read, remove, renamed, restore, type Sub } from './edit';
import { PlaceSheet } from './PlaceSheet';

type Props = { category: Category; /** Leads back to this page. */ again: () => void; onLeave: () => void };

/** Changes one category: its name, its picture and its finer kinds, all saved together. */
export function EditCategory({ category: c, again, onLeave }: Props) {
  const toast = useToast();
  const online = useOnline();
  const undo = useUndo();
  const { before, form, change: put, saved } = useForm<Form>(`category/${c.id}`, formOf(c), '고친 내용 버림', again);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<'art' | 'place' | null>(null);
  const [fresh, setFresh] = useState<string>();
  const url = `/api/categories/${c.id}`;
  const save = useAct((patch: CategoryPatch) => api.write<Pick<TidyResult, 'undo'>>('PATCH', url, patch), {
    quiet: true,
    done: ({ undo: id }) => {
      saved();
      onLeave();
      toast.show('저장함', () => undo(id!));
    },
  });
  const erase = useAct(({ to }: { to?: Place; name?: string }) => api.write<TidyResult>('DELETE', url, to && { to }), {
    quiet: true,
    done: ({ n, undo: id }, { name }) => {
      saved();
      onLeave();
      toast.show(name ? `${c.name} 지움, ${countText(n)}가지를 ${ro(name)} 옮김` : `${c.name} 지움`, () => undo(id!));
    },
  });
  const change = (part: Partial<Form>) => {
    put(part);
    setProblem(null);
    save.reset();
    erase.reset();
  };
  const press = () => {
    const typed = read(before, form);
    if ('problem' in typed) return setProblem(typed.problem);
    if (Object.keys(typed.patch).length) return save.mutate(typed.patch);
    saved();
    onLeave();
  };
  const add = () => {
    const subs = addSub(form.subs);
    setFresh(subs.at(-1)!.key);
    change({ subs });
  };
  const busy = save.isPending || erase.isPending;
  return (
    <AboveKeys>
      <Top title="카테고리 고치기" back={{ label: '뒤로', go: onLeave }} height={150} picture={<ProductArt art={form.art} width={76} />}>
        <TextButton onPress={() => setOpen('art')} style={{ alignSelf: 'flex-start', marginLeft: -10, marginTop: 4, marginBottom: -8 }}>그림 바꾸기</TextButton>
      </Top>
      <Problem>{problem ?? save.error?.message ?? erase.error?.message}</Problem>
      <OfflineBand />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }}>
        <Line label="이름" labelWidth={96} value={form.name} onChangeText={(name) => change({ name })} maxLength={30} placeholder="예: 건강식품" />
        <View style={styles.band}>
          <Txt size={19} weight={800} style={{ flex: 1 }}>세부 종류</Txt>
          <Txt tint={color.soft}>{form.subs.filter((s) => !s.out).length}가지</Txt>
        </View>
        {form.subs.map((s) => (
          <SubLine
            key={s.key}
            sub={s}
            n={(s.was !== undefined && c.counts[s.was]) || 0}
            autoFocus={s.key === fresh}
            onName={(name) => change({ subs: form.subs.map((x) => (x.key === s.key ? { ...x, name } : x)) })}
            onOut={() => change({ subs: remove(form.subs, s.key) })}
            onBack={() => change({ subs: restore(form.subs, s.key) })}
          />
        ))}
        <Press onPress={add} style={[styles.row, { gap: 10 }]}>
          <Icon name="plus" size={24} />
          <Txt size={19} weight={700}>종류 추가</Txt>
        </Press>
        <TextButton tint={color.warn} size={18} weight={700} onPress={() => online && !busy && (c.total ? setOpen('place') : erase.mutate({}))} style={{ marginVertical: 18, alignSelf: 'center' }}>카테고리 지우기</TextButton>
      </ScrollView>
      <Footer>
        <Pill tone="light" style={{ width: 112 }} onPress={onLeave}>취소</Pill>
        <Pill style={{ flex: 1 }} busy={busy} disabled={!online} onPress={press}>저장</Pill>
      </Footer>
      {open === 'art' && (
        <Sheet label="그림 바꾸기" onClose={() => setOpen(null)}>
          <Title size={25} style={{ marginBottom: 14 }}>그림 바꾸기</Title>
          <ArtGrid art={form.art} onPick={(art) => (change({ art }), setOpen(null))} />
        </Sheet>
      )}
      {open === 'place' && (
        <PlaceSheet
          title={`상품 ${countText(c.total)}가지를 어디로 옮길까요?`}
          note={`옮긴 다음 ${c.name} 카테고리를 지워요. 지운 뒤에도 바로 되돌릴 수 있어요.`}
          without={c.id}
          onChoose={(to, name) => erase.mutate({ to, name })}
          onClose={() => setOpen(null)}
        />
      )}
    </AboveKeys>
  );
}

type SubProps = { sub: Sub; /** Products under it. */ n: number; autoFocus: boolean; onName: (name: string) => void; onOut: () => void; onBack: () => void };

function SubLine({ sub: s, n, autoFocus, onName, onOut, onBack }: SubProps) {
  const name = s.was ?? (s.name.trim() || '새 종류');
  if (s.out) {
    return (
      <View style={[styles.row, styles.changed, { paddingVertical: 8 }]}>
        <Txt size={18} line={1.45} style={{ flex: 1 }}><Txt size={18} weight={700}>{name}</Txt> 뺌.{n > 0 && ` 상품 ${countText(n)}가지는 전체에 남아요`}</Txt>
        <TextButton label={`${name} 되돌리기`} weight={700} onPress={onBack}>되돌리기</TextButton>
      </View>
    );
  }
  return (
    <View style={[styles.row, (isNew(s) || renamed(s)) && styles.changed]}>
      <TextInput accessibilityLabel={`${s.was ?? '새 종류'} 이름`} value={s.name} onChangeText={onName} autoFocus={autoFocus} maxLength={30} maxFontSizeMultiplier={1.3} placeholder="종류 이름" placeholderTextColor={color.off} style={styles.input} />
      <Txt tint={color.muted}>{isNew(s) ? '새로 추가' : `${countText(n)}가지`}</Txt>
      <TextButton label={`${name} 빼기`} weight={700} onPress={onOut}>빼기</TextButton>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { minHeight: 46, paddingHorizontal: 20, backgroundColor: color.air, flexDirection: 'row', alignItems: 'center' },
  row: { minHeight: 60, paddingLeft: 20, paddingRight: 10, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 4 },
  changed: { backgroundColor: color.changed },
  input: { flex: 1, minWidth: 0, height: 52, padding: 0, color: color.ink, fontFamily: face(700), fontSize: 19, letterSpacing: -0.5 },
});
