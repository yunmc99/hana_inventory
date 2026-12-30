import type { InvoiceView, ProductRow } from '@hana/core';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { Pill, TextButton } from '../ui/Press';
import { Footer } from '../ui/Screen';
import { Shade } from '../ui/Shade';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { Strip, stripHeight } from './Paper';
import { type Answer, type Card, nameOf, type Spot } from './questions';
import type { Answering } from './useAnswers';

/** Goods on a shelf, where there is no line of the paper to show. */
function Goods({ goods, height }: { goods: ProductRow[]; height: number }) {
  const width = Math.min(104, height * 0.56);
  return (
    <View style={[styles.shelf, { height }]}>
      <Shade height={20} />
      {goods.slice(0, 4).map((p) => <ProductPicture key={p.id} product={p} width={goods.length > 3 ? 68 : width} />)}
    </View>
  );
}

/** One question at a time, with what it is about above it. */
export function AskCard({ invoice, card, answering: { act, busy }, onPaper }: { invoice: InvoiceView; card: Card; answering: Answering; onPaper: (spot: Spot) => void }) {
  const online = useOnline();
  const { ask, why, yes, no, links, spot, goods, match } = card;
  // On a small phone the product to compare with must not end up below the buttons.
  const screen = useWindowDimensions().height;
  const small = screen < 700;
  const height = small && match ? 96 : stripHeight(screen);
  const button = ({ text, act: what }: Answer, tone: 'dark' | 'light') => (
    <Pill key={text} tone={tone} height={small ? 54 : 62} size={text.length > 17 ? 18 : 20} busy={busy === what} disabled={!online || !!busy} onPress={() => act(what)}>{text}</Pill>
  );
  return (
    <>
      {spot ? <Strip invoice={invoice} spot={spot} name={'line' in spot ? nameOf(spot.line) : undefined} height={height} onPress={() => onPaper(spot)} /> : <Goods goods={goods ?? []} height={height} />}
      <ScrollView style={{ flex: 1, backgroundColor: color.white }} contentContainerStyle={{ flexGrow: 1, paddingTop: 20, paddingBottom: 10 }}>
        <View aria-live="polite" style={{ paddingHorizontal: 20 }}>
          <Title size={ask.length > 24 ? 25 : 28}>{ask}</Title>
          {!!why && <Txt size={18} tint={color.soft} line={1.5} style={{ marginTop: 6 }}>{why}</Txt>}
        </View>
        {match && (
          <View style={styles.match}>
            <View style={{ flex: 1, minWidth: 0, paddingVertical: 12 }}>
              <Txt size={22} weight={700} line={1.3} numberOfLines={2}>{match.product.name}</Txt>
              <Txt tint={color.soft}>{match.note}</Txt>
              {!!match.differs && <Txt weight={600} tint={color.low}>{match.differs}</Txt>}
            </View>
            <ProductPicture product={match.product} width={84} />
          </View>
        )}
        <View style={styles.links}>{links.map(({ text, act: what }) => <TextButton key={text} onPress={() => !busy && online && act(what)}>{text}</TextButton>)}</View>
      </ScrollView>
      <Footer>
        <View style={{ flex: 1, gap: 10 }}>
          {button(yes, 'dark')}
          {no && button(no, 'light')}
        </View>
      </Footer>
    </>
  );
}

const styles = StyleSheet.create({
  shelf: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 14, overflow: 'hidden', backgroundColor: color.air },
  match: { marginTop: 16, minHeight: 112, paddingLeft: 20, paddingRight: 26, flexDirection: 'row', alignItems: 'flex-end', gap: 14, overflow: 'hidden', backgroundColor: color.air },
  links: { marginTop: 'auto', paddingTop: 10, paddingHorizontal: 10, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
