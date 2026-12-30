import { countText, type ProductRow, type StockResult } from '@hana/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, FlatList, type FlatListInstance, StyleSheet, type TextInputInstance, useWindowDimensions, View } from 'react-native';
import type { ApiError } from '../api/client';
import { useAct } from '../api/hooks';
import { api, queries, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { type CountChange, useCount } from '../stock/useCount';
import { casesText } from '../ui/CountBox';
import { Icon } from '../ui/Icon';
import { Pill, Press } from '../ui/Press';
import { Footer } from '../ui/Screen';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Txt } from '../ui/Txt';
import { CountBar } from './CountBar';

const ROW = 64;
const NOW = 112;

type Props = {
  /** The key of the list these products came from. */
  list: readonly unknown[];
  products: ProductRow[];
  start: string | null;
  onFix: (product: ProductRow) => void;
  /** What the bottom shows when nothing in this category is left. */
  finished: ReactNode;
};

/** Goes through one category from top to bottom: a number, a press, and the next product is up. */
export function Counting({ list, products: known, start, onFix, finished }: Props) {
  const online = useOnline();
  const toast = useToast();

  // Counts on their way to the server. The next product does not wait for them.
  const [sent, setSent] = useState<Record<string, number>>({});
  const products = known.map((p) => (p.id in sent ? { ...p, stock: sent[p.id]! } : p));
  const forget = (ids: string[]) => setSent((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !ids.includes(id))));
  // The list shows a saved count a moment after the answer, so a count is only let go once the list has it.
  useEffect(() => {
    const here = known.filter((p) => p.id in sent && p.stock !== null).map((p) => p.id);
    if (here.length) forget(here);
  }, [known]);
  const big = Math.min(1.3, useWindowDimensions().fontScale);
  const [row, tall] = [ROW * big, NOW * big];

  // The product being counted stays the same until the person moves on, even when another phone counts it meanwhile.
  const [at, setAt] = useState(start);
  const now = products.find((p) => p.id === at) ?? products.find((p) => p.stock === null) ?? null;
  const index = now ? products.indexOf(now) : -1;
  if (now && now.id !== at) setAt(now.id);

  const count = useCount(now?.stock ?? null);
  const [counting, setCounting] = useState(now?.id);
  if (counting !== now?.id) {
    // A number that was typed for one product must never end up on another.
    setCounting(now?.id);
    count.reset();
  }

  const input = useRef<TextInputInstance>(null);
  const typed = useRef(false);
  const move = (id: string | null) => {
    setAt(id);
    if (typed.current) input.current?.focus();
  };
  const save = useAct(({ id, change }: { id: string; name: string; change: CountChange }) => api.write<StockResult>('POST', `/api/products/${id}/stock`, change), {
    quick: true,
    done: ({ after }, { id }) => void queries.setQueryData<ProductRow[]>(list, (old) => old?.map((p) => (p.id === id ? { ...p, stock: after } : p))),
    failed: (error, { id, name }) => {
      forget([id]);
      toast.show(`${name} ${(error as ApiError).code === 'offline' ? '' : '저장 못 함. '}${error.message}`);
    },
  });
  const press = () => {
    if (!now || !count.change || !online) return;
    save.mutate({ id: now.id, name: now.name, change: count.change });
    setSent({ ...sent, [now.id]: count.n! });
    const next = [...products.slice(index + 1), ...products.slice(0, index)].find((p) => p.stock === null);
    move(next?.id ?? null);
  };

  // The one just counted stays in sight above the next one.
  const view = useRef<FlatListInstance>(null);
  const top = Math.max(0, index - 1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (index >= 0) AccessibilityInfo.isReduceMotionEnabled().then((still) => view.current?.scrollToOffset({ offset: top * row, animated: !still }));
  }, [now?.id]);
  return (
    <>
      <FlatList
        ref={view}
        data={products}
        extraData={[now?.id, count.text]}
        keyExtractor={(p) => p.id}
        initialScrollIndex={products.length ? top : undefined}
        initialNumToRender={12}
        getItemLayout={(_, i) => ({ index: i, length: i === index ? tall : row, offset: i * row + (index >= 0 && i > index ? tall - row : 0) })}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 120 }}
        renderItem={({ item: p }) => {
          const on = p.id === now?.id;
          const n = on ? count.n : p.stock;
          const cases = casesText(n, p.perBox);
          return (
            <Press
              testID="to-count"
              accessibilityLabel={[p.name, p.size, p.stock === null ? '아직 안 셈' : `${countText(p.stock)}개`].filter(Boolean).join(' ')}
              aria-selected={on}
              disabled={p.id in sent}
              onPress={() => (p.stock !== null && !on ? onFix(p) : move(p.id))}
              style={[styles.row, { height: on ? tall : row }, on && { backgroundColor: color.air }]}
            >
              <View style={{ width: 54, alignItems: 'center' }}><ProductPicture product={p} width={on ? 54 : 36} /></View>
              <View style={{ flex: 1 }}>
                <Txt size={on ? 21 : 18} weight={700} line={1.25} numberOfLines={on ? 2 : 1}>
                  {p.name}
                  {on && !!p.size && <Txt size={18} line={1.25} tint={color.soft}> {p.size}</Txt>}
                </Txt>
                <Txt size={16} line={1.35} tint={color.soft} numberOfLines={1}>{[!on && p.size, cases].filter(Boolean).join(', ')}</Txt>
              </View>
              {n !== null && <Txt size={on ? 32 : 20} weight={800} line={1.2} numberOfLines={1}>{countText(n)}개</Txt>}
              {p.stock !== null && !on && <View style={[styles.done, p.id in sent && { opacity: 0.25 }]}><Icon name="check" size={20} width={2.8} tint={color.white} /></View>}
            </Press>
          );
        }}
      />
      <Footer>
        {now ? (
          <View style={{ flex: 1 }}>
            {count.problem && <Txt role="alert" weight={600} center tint={color.warn} style={{ marginBottom: 8 }}>{count.problem}</Txt>}
            <CountBar
              ref={input}
              count={count}
              perBox={now.perBox}
              onType={(text) => {
                typed.current = true;
                count.type(text);
              }}
              onStep={(by) => {
                typed.current = false;
                count.add(by);
              }}
              onDone={press}
            />
            <Pill height={62} size={21} disabled={!online || !count.change} onPress={press}>{count.n === null ? '몇 개 있는지 넣어 주세요' : `${countText(count.n)}개 저장`}</Pill>
          </View>
        ) : (
          finished
        )}
      </Footer>
    </>
  );
}

const styles = StyleSheet.create({
  row: { paddingLeft: 14, paddingRight: 18, borderBottomWidth: 1, borderBottomColor: color.line, flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'hidden' },
  done: { width: 32, height: 32, borderRadius: 16, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
});
