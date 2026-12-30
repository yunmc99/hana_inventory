import { countText, type Place, type ProductRow, ro, type TidyResult } from '@hana/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ApiError } from '../api/client';
import { useAct, useUndo } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { PlaceSheet } from '../category/PlaceSheet';
import { EraseSheet } from '../product/EraseSheet';
import { Ask } from '../ui/Ask';
import { Pill } from '../ui/Press';
import { Footer } from '../ui/Screen';
import { Shade } from '../ui/Shade';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Txt } from '../ui/Txt';

type Props = { products: ProductRow[]; /** The category on the screen. */ here: string; onDone: () => void };

/** What can be done with all the chosen products at once. */
export function PickBar({ products, here, onDone }: Props) {
  const toast = useToast();
  const online = useOnline();
  const undo = useUndo();
  const [asking, setAsking] = useState<'place' | 'stop' | 'erase' | null>(null);
  const close = () => setAsking(null);
  const ids = products.map((p) => p.id);
  const n = countText(products.length);
  const said = (text: string, id: string | null) => {
    onDone();
    toast.show(text, id ? () => undo(id) : undefined);
  };
  /** Every product was joined or deleted meanwhile, so there is nothing left to choose from. */
  const failed = (error: Error) => {
    close();
    toast.show(error.message);
    if ((error as ApiError).code === 'changed') onDone();
  };
  const move = useAct(({ to }: { to: Place; name: string }) => api.write<TidyResult>('POST', '/api/products/move', { ids, ...to }), {
    done: ({ n: moved, undo: id }, { to, name }) => {
      const same = to.categoryId === here;
      said(same && !to.sub ? `${countText(moved)}가지 종류를 비움` : `${countText(moved)}가지를 ${ro(same ? to.sub : name)} 옮김`, id);
    },
    failed,
  });
  const stop = useAct(() => api.write<TidyResult>('POST', '/api/products/stop', { ids }), { done: ({ n: stopped, undo: id }) => (close(), said(`${countText(stopped)}가지 판매 중지함`, id)), failed });
  const off = !products.length || !online || move.isPending;
  return (
    <Footer>
      <Pill style={styles.pill} busy={move.isPending} disabled={off} onPress={() => setAsking('place')}>옮기기</Pill>
      <Pill tone="light" style={styles.pill} disabled={off} onPress={() => setAsking('stop')}>판매 중지</Pill>
      <Pill tone="warn" style={styles.pill} disabled={off} onPress={() => setAsking('erase')}>완전 삭제</Pill>
      {asking === 'place' && <PlaceSheet title={`${n}가지를 어디로 옮길까요?`} here={here} onChoose={(to, name) => move.mutate({ to, name })} onClose={close} />}
      {asking === 'stop' && (
        <Ask title={`${n}가지 판매를 중지할까요?`} yes="판매 중지" busy={stop.isPending} disabled={!online} onYes={() => stop.mutate(undefined)} onClose={close}>
          <View style={styles.shelf}>
            <Shade height={14} />
            {products.slice(0, 5).map((p) => <ProductPicture key={p.id} product={p} width={58} />)}
          </View>
          <Txt size={18} tint={color.soft} line={1.55}>재고 목록과 부족 알림에서 빠져요. 기록은 남아요. 설정의 “판매 중지한 상품”에서 되살릴 수 있어요.</Txt>
        </Ask>
      )}
      {asking === 'erase' && (
        <EraseSheet
          products={products}
          onClose={close}
          onDone={({ erased, stopped, undo: id }) => {
            const only = !erased && products.length === 1 ? products[0]!.name : null;
            said(only ? `${only} 판매 중지함` : [erased && `${countText(erased)}가지 지움`, stopped && `${countText(stopped)}가지 판매 중지함`].filter(Boolean).join(', '), id);
          }}
        />
      )}
    </Footer>
  );
}

const styles = StyleSheet.create({
  // Three words side by side on the smallest phone.
  pill: { flex: 1, paddingHorizontal: 6 },
  shelf: { height: 92, marginHorizontal: -20, marginTop: 4, marginBottom: 14, overflow: 'hidden', backgroundColor: color.air, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 12 },
});
