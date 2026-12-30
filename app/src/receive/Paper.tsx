import type { InvoiceView, LineView } from '@hana/core';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Platform, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnline } from '../api/session';
import { Photo } from '../art/Photo';
import { IconButton, Pill, Press, TextButton } from '../ui/Press';
import { Frame } from '../ui/Screen';
import { color, MAX_WIDTH } from '../ui/theme';
import { Txt } from '../ui/Txt';
import type { Spot } from './questions';

const GROUND = '#C9C3B6';
/** How much wider than the screen a page is, so that its small print can be read. */
const ZOOM = 1.24;

/** Never past the edge of the page. */
const within = (shift: number, room: number, size: number) => Math.min(0, Math.max(Math.min(0, room - size), shift));

/** About a quarter of the screen. */
export const stripHeight = (screen: number) => Math.min(214, Math.round(screen * 0.26));

const useWidth = () => Math.min(MAX_WIDTH, useWindowDimensions().width);

/** The page of a place on the paper, and how far down it is, from 0 to 1. */
function placeOf(v: InvoiceView, spot: Spot) {
  const line = 'line' in spot ? spot.line : null;
  const n = 'line' in spot ? spot.line.page : spot.page;
  const page = v.pages.find((p) => p.n === n) ?? v.pages[0];
  if (!page?.fileId || !page.width || !page.height) return null;
  const { fileId, width, height } = page;
  const area = line?.area ?? null;
  // The total stands below the last line, wherever that is.
  const bottom = Math.max(...v.lines.map((l) => (l.page === n && l.area ? l.area.y + l.area.h : 0)));
  const middle = area ? area.y + area.h / 2 : 'at' in spot && spot.at === 'bottom' ? (bottom || 0.9) + 0.06 : 0;
  return { n: page.n, fileId, tall: height / width, area, middle };
}

const Mark = ({ area, width, height }: { area: NonNullable<LineView['area']>; width: number; height: number }) => {
  const h = Math.max(16, area.h * height + 6);
  return <View testID="mark" style={{ position: 'absolute', left: area.x * width - 8, width: area.w * width + 16, top: (area.y + area.h / 2) * height - h / 2, height: h, borderRadius: 4, backgroundColor: 'rgba(255,205,60,0.42)' }} />;
};

function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled().then(setStill), []);
  return still;
}

/** A strip of the real invoice that moves along with the line a person is looking at. */
export function Strip({ invoice, spot, name, height, onPress }: { invoice: InvoiceView; spot: Spot; /** What the mark is on. */ name?: string; height?: number; onPress: () => void }) {
  const width = useWidth();
  const window = useWindowDimensions();
  const room = height ?? stripHeight(window.height);
  const place = placeOf(invoice, spot);
  const wide = width * (place?.area ? Math.min(ZOOM, 0.97 / place.area.w) : place ? 1.08 : 1);
  const high = wide * (place?.tall ?? 1);
  const x = within(width / 2 - (place?.area ? place.area.x + place.area.w / 2 : 0.5) * wide, width, wide);
  const y = within(room / 2 - (place?.middle ?? 0) * high, room, high);

  const still = useStill();
  const [at] = useState(() => new Animated.ValueXY({ x, y }));
  useEffect(() => {
    const move = Animated.timing(at, { toValue: { x, y }, duration: still ? 0 : 240, useNativeDriver: Platform.OS !== 'web' });
    move.start();
    return () => move.stop();
  }, [x, y, still, at]);

  return (
    <Press testID="paper" accessibilityLabel={name ? `invoice에서 ${name} 줄` : 'invoice 크게 보기'} accessibilityHint="누르면 크게 보여요" onPress={onPress} style={{ height: room, overflow: 'hidden', backgroundColor: GROUND }}>
      {place && (
        <Animated.View testID="page" style={{ width: wide, height: high, transform: at.getTranslateTransform() }}>
          <Photo id={place.fileId} label={`invoice ${place.n}번째 장`} style={{ width: wide, height: high }} />
          {place.area && <Mark area={place.area} width={wide} height={high} />}
        </Animated.View>
      )}
      <View style={styles.edge} />
    </Press>
  );
}

/** One line of the paper, large enough to read, in two halves. */
export function CutOuts({ invoice, line }: { invoice: InvoiceView; line: LineView }) {
  const [room, setRoom] = useState(0);
  const place = placeOf(invoice, { line });
  if (!place?.area) return null;
  const { area, tall, fileId, middle } = place;
  const wide = room / (area.w * SHOWN + 0.01);
  const high = wide * tall;
  // Not so high that the lines above and below are in it.
  const cut = Math.min(42, Math.max(26, Math.round(area.h * high * 1.6)));
  return (
    <View aria-label="invoice에 적힌 줄" role="img" onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ gap: 4 }}>
      {room > 0 &&
        [0, 1].map((half) => (
          <View key={half} style={[styles.cut, { height: cut }]}>
            <View style={{ width: wide, height: high, transform: [{ translateX: -(area.x + half * area.w * (1 - SHOWN)) * wide + 2 }, { translateY: cut / 2 - middle * high }] }}>
              <Photo id={fileId} label="" style={{ width: wide, height: high }} />
            </View>
          </View>
        ))}
    </View>
  );
}

/** A little more than half, so that a word in the middle is whole in one of them. */
const SHOWN = 0.57;

/** A whole page to move around in, for whatever the strip does not show. */
export function PageView({ invoice, spot, onRemove, onClose }: { invoice: InvoiceView; spot: Spot; /** Goes on without this page: it is there twice, or it is another paper. */ onRemove?: (n: number) => void; onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const width = useWidth();
  const { height } = useWindowDimensions();
  const place = placeOf(invoice, spot);
  const [n, setN] = useState(place?.n ?? invoice.pages[0]?.n ?? 1);
  const [removing, setRemoving] = useState(false);
  const online = useOnline();
  const down = useRef<ScrollViewInstance>(null);
  const across = useRef<ScrollViewInstance>(null);
  const at = invoice.pages.findIndex((p) => p.n === n);
  const page = invoice.pages[at];
  const wide = width * 2;
  const high = page?.width && page.height ? (wide * page.height) / page.width : 0;
  const here = place?.n === n ? place : null;
  useEffect(() => {
    // Once the page has its size, else there is nowhere to go yet.
    const timer = setTimeout(() => {
      down.current?.scrollTo({ y: Math.max(0, (here?.middle ?? 0) * high - height / 3), animated: false });
      across.current?.scrollTo({ x: here?.area ? Math.max(0, here.area.x * wide - 16) : 0, animated: false });
    }, 0);
    return () => clearTimeout(timer);
  }, [n]);
  const go = (to: number) => setN(invoice.pages[to]!.n);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Frame back={GROUND}>
        <View role="dialog" aria-label="invoice 크게 보기" style={{ flex: 1 }}>
          <View style={[styles.bar, { paddingTop: top + 8 }]}>
            <Txt size={20} weight={800} style={{ flex: 1 }}>{invoice.pages.length > 1 ? `${invoice.pages.length}장 중 ${at + 1}번째` : 'invoice'}</Txt>
            <IconButton icon="close" label="닫기" onPress={onClose} />
          </View>
          <ScrollView ref={down} style={{ flex: 1 }}>
            <ScrollView ref={across} horizontal>
              {page?.fileId && (
                <View style={{ width: wide, height: high }}>
                  <Photo id={page.fileId} label={`invoice ${n}번째 장`} style={{ width: wide, height: high }} />
                  {here?.area && <Mark area={here.area} width={wide} height={high} />}
                </View>
              )}
            </ScrollView>
          </ScrollView>
          {invoice.pages.length > 1 && (
            <View style={[styles.foot, { paddingBottom: bottom + 12 }]}>
              {removing ? (
                <>
                  <Txt size={18} weight={700} center>이 장을 뺄까요?</Txt>
                  <Txt size={17} tint={color.soft} center style={{ marginBottom: 12 }}>이 장에서 읽은 상품도 목록에서 빠져요.</Txt>
                  <View style={styles.turn}>
                    <Pill tone="light" style={{ width: 112 }} onPress={() => setRemoving(false)}>취소</Pill>
                    <Pill style={{ flex: 1 }} disabled={!online} onPress={() => onRemove!(n)}>네, 뺄게요</Pill>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.turn}>
                    <Pill tone="light" style={{ flex: 1 }} disabled={at <= 0} onPress={() => go(at - 1)}>앞 장</Pill>
                    <Pill tone="light" style={{ flex: 1 }} disabled={at >= invoice.pages.length - 1} onPress={() => go(at + 1)}>다음 장</Pill>
                  </View>
                  {onRemove && <TextButton style={{ marginTop: 4, marginBottom: -8 }} onPress={() => setRemoving(true)}>이 장 빼기</TextButton>}
                </>
              )}
            </View>
          )}
        </View>
      </Frame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, boxShadow: 'inset 0 -12px 16px -10px rgba(29,43,42,0.45)', pointerEvents: 'none' },
  cut: { overflow: 'hidden', borderWidth: 1, borderColor: color.line, backgroundColor: color.white },
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingBottom: 6, backgroundColor: color.white },
  foot: { paddingTop: 12, paddingHorizontal: 16, backgroundColor: color.white },
  turn: { flexDirection: 'row', gap: 10 },
});
