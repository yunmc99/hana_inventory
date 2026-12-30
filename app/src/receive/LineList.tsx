import type { LineView } from '@hana/core';
import { type ReactNode, useEffect, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { ProductPicture } from '../art/ProductPicture';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';
import { rowOf } from './rows';

const SOFT = '#4A5F69';

function Row({ line, now, onPress }: { line: LineView; now: boolean; onPress: () => void }) {
  const { name, qty, sub, low } = rowOf(line);
  const checked = line.state !== 'check' && line.state !== 'later';
  return (
    <Press testID="line" aria-current={now} accessibilityLabel={[name, qty, sub, checked && '확인함'].filter(Boolean).join(', ')} onPress={onPress} style={[styles.row, now && styles.now]}>
      <View style={{ width: now ? 54 : 40, alignItems: 'center' }}>
        {checked ? <View style={styles.done}><Icon name="check" size={21} width={3} tint={color.white} /></View> : line.product && <ProductPicture product={line.product} width={now ? 50 : 38} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={now ? 22 : 18} weight={now ? 700 : 600} line={1.3} numberOfLines={now ? 3 : 2}>{name}</Txt>
        {!!sub && <Txt size={16} line={1.35} tint={low ? color.low : SOFT} weight={low ? 600 : 500}>{sub}</Txt>}
      </View>
      <Txt size={now ? 32 : 20} weight={now ? 800 : 700} line={1.2} tint={low ? color.low : color.ink} style={{ flexShrink: 0 }}>{qty}</Txt>
    </Press>
  );
}

/** What is on the invoice, one under the other. The one to look at now is large and stays in sight. */
export function LineList({ lines, now, onPress, children }: { lines: LineView[]; now: string | undefined; onPress: (line: LineView) => void; children?: ReactNode }) {
  const list = useRef<ScrollViewInstance>(null);
  const tops = useRef(new Map<string, number>());
  const seen = useRef(false);
  useEffect(() => {
    // After the rows have their new heights.
    const timer = setTimeout(() => {
      const top = now && tops.current.get(now);
      if (typeof top === 'number') list.current?.scrollTo({ y: Math.max(0, top - 60), animated: seen.current });
      seen.current = true;
    }, 60);
    return () => clearTimeout(timer);
  }, [now]);
  return (
    <ScrollView ref={list} style={{ flex: 1, backgroundColor: color.white }}>
      {lines.map((line) => (
        <View key={line.id} onLayout={(e) => void tops.current.set(line.id, e.nativeEvent.layout.y)}>
          <Row line={line} now={line.id === now} onPress={() => onPress(line)} />
        </View>
      ))}
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, paddingVertical: 7, paddingLeft: 12, paddingRight: 18, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: color.line },
  now: { minHeight: 92, backgroundColor: color.air },
  done: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink },
});
