import { countText, type MergeGroup, yeyo } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAct, useGroups } from '../../../src/api/hooks';
import { api, useOnline } from '../../../src/api/session';
import { ProductArt } from '../../../src/art/ProductArt';
import { AllDone } from '../../../src/setup/AllDone';
import { goBack } from '../../../src/ui/back';
import { Icon } from '../../../src/ui/Icon';
import { Loaded } from '../../../src/ui/Loaded';
import { Pill, Press } from '../../../src/ui/Press';
import { Footer, Header, OfflineBand } from '../../../src/ui/Screen';
import { Shade } from '../../../src/ui/Shade';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

type Row = MergeGroup['rows'][number];

/** What joining does to the counts. Two counts are added up, and one that is missing makes the sum unknown. */
function outcome(rows: Row[]): string {
  if (rows.length < 2) return '고른 것이 하나라 묶을 것이 없어요';
  const counted = rows.filter((r) => r.stock !== null);
  if (counted.length === rows.length) return `합치면 ${countText(counted.reduce((sum, r) => sum + r.stock!, 0))}개예요`;
  return counted.length ? '안 센 상품이 있어서 묶은 뒤에 다시 세어야 해요' : '묶으면 앞으로 재고를 하나로 봐요';
}

function Question({ group: g, last }: { group: MergeGroup; last: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  // Another size is most likely another product, so it starts outside.
  const [flipped, setFlipped] = useState<string[]>([]);
  const on = (r: Row) => r.differs === flipped.includes(r.productId);
  const flip = (id: string) => setFlipped(flipped.includes(id) ? flipped.filter((x) => x !== id) : [...flipped, id]);
  const chosen = g.rows.filter(on);

  const undo = useAct((what: { mergeId: string } | { groupId: string }) => api.write('POST', '/api/setup/undo', what), { done: () => toast.show('되돌림') });
  const answer = useAct((productIds: string[]) => api.write<{ mergeId: string | null }>('POST', `/api/setup/groups/${g.id}/merge`, { productIds }), {
    done: ({ mergeId }, { length }) => {
      if (mergeId) toast.show(`${g.name} ${length}개 묶음`, () => undo.mutate({ mergeId }));
      else toast.show(`${g.name} 따로 둠`, () => undo.mutate({ groupId: g.id }));
    },
  });
  const later = useAct(() => api.write('POST', `/api/setup/groups/${g.id}/later`), { done: () => toast.show('맨 뒤로 보냄') });
  const busy = answer.isPending || later.isPending;
  return (
    <>
      <View style={styles.shelf}>
        <Shade height={20} />
        <Title size={g.name.length > 12 ? 21 : 26} style={{ flex: 1 }}>모두 {yeyo(g.name)}?</Title>
        <ProductArt art={g.art} width={92} style={{ alignSelf: 'flex-end', marginBottom: -2 }} />
      </View>
      <ScrollView style={{ flex: 1 }}>
        <Txt line={1.5} tint={color.soft} style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 10 }}>다른 상품이 있으면 눌러서 빼 주세요.</Txt>
        {g.rows.map((r) => {
          const info = [r.supplier, r.size, r.stock !== null && `${countText(r.stock)}개`].filter(Boolean).join(', ');
          return (
            <Press key={r.productId} accessibilityRole="checkbox" accessibilityLabel={`${r.name}, ${info}${r.differs ? ', 규격 다름' : ''}`} accessibilityState={{ checked: on(r) }} aria-checked={on(r)} onPress={() => flip(r.productId)} style={styles.row}>
              <View style={[styles.box, on(r) && { backgroundColor: color.ink }]}>{on(r) && <Icon name="check" size={22} width={2.8} tint={color.white} />}</View>
              <View style={{ flex: 1 }}>
                <Txt size={18} weight={700} tint={on(r) ? color.ink : color.muted}>{r.name}</Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 }}>
                  <Txt size={16} tint={color.soft} style={{ flexShrink: 1 }}>{info}</Txt>
                  {r.differs && <View style={styles.odd}><Txt size={16} weight={700}>규격 다름</Txt></View>}
                </View>
              </View>
            </Press>
          );
        })}
        <View style={{ height: 24, borderTopWidth: 1, borderTopColor: color.line }} />
      </ScrollView>
      <Footer>
        <View style={{ flex: 1 }}>
          <Txt weight={600} center style={{ marginBottom: 10 }}>{outcome(chosen)}</Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pill tone="light" height={62} size={21} style={{ width: 112 }} disabled={!online || busy} onPress={() => (last ? goBack(router, '/settings') : later.mutate(undefined))}>나중에</Pill>
            <Pill height={62} size={21} style={{ flex: 1 }} busy={answer.isPending} disabled={!online || busy || !chosen.length} onPress={() => answer.mutate(chosen.map((r) => r.productId))}>{chosen.length > 1 ? `${chosen.length}개를 하나로 묶기` : '따로 두기'}</Pill>
          </View>
        </View>
      </Footer>
    </>
  );
}

export default function Group() {
  const router = useRouter();
  const groups = useGroups();
  const left = groups.data?.length;
  return (
    <>
      <Header title="같은 상품 묶기" size={26} note={left === undefined ? '' : left ? `${left}개 남음` : '남은 것 없음'} back={{ label: '설정으로', go: () => goBack(router, '/settings') }} />
      <OfflineBand />
      <Loaded query={groups}>
        {([g, ...rest]) => (g ? <Question key={`${g.id} ${g.rows.map((r) => r.productId).join()}`} group={g} last={!rest.length} /> : <AllDone title="다 묶었어요" />)}
      </Loaded>
    </>
  );
}

const styles = StyleSheet.create({
  shelf: { minHeight: 126, paddingTop: 32, paddingLeft: 20, paddingRight: 24, flexDirection: 'row', gap: 12, overflow: 'hidden', backgroundColor: color.air },
  row: { minHeight: 78, paddingVertical: 8, paddingLeft: 16, paddingRight: 20, borderTopWidth: 1, borderTopColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 14 },
  box: { width: 32, height: 32, borderRadius: 9, borderWidth: 2, borderColor: color.ink, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' },
  odd: { paddingVertical: 1, paddingHorizontal: 10, borderRadius: 12, backgroundColor: color.yellow },
});
