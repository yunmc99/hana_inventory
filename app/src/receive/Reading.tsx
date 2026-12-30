import type { InvoicePageView } from '@hana/core';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { TextButton } from '../ui/Press';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';
import { Page } from './drawings';

const [WIDTH, FROM, TO] = [252, 56, 280];

/** The server reads by itself. Nobody has to wait here. */
export function Reading({ pages, onDelete }: { pages: InvoicePageView[]; onDelete: () => void }) {
  const at = useRef(new Animated.Value(FROM)).current;
  useEffect(() => {
    const move = Animated.loop(Animated.timing(at, { toValue: TO, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    let here = true;
    AccessibilityInfo.isReduceMotionEnabled().then((still) => here && !still && move.start(), () => {});
    return () => {
      here = false;
      move.stop();
    };
  }, [at]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 40, paddingHorizontal: 24 }}>
      <View style={styles.paper}>
        <Page width={WIDTH} />
        <Animated.View style={[styles.light, { transform: [{ translateY: at }] }]} />
      </View>
      <Title size={27} center style={{ marginTop: 30 }}>invoice를 읽고 있어요</Title>
      {pages.length > 1 && <Txt role="status" aria-live="polite" size={18} weight={700} center style={{ marginTop: 4 }}>{pages.length}장 중 {pages.filter((p) => p.fileId).length}장 읽음</Txt>}
      <Txt size={18} tint={color.soft} center style={{ marginTop: 4 }}>나갔다 와도 계속 읽어요.</Txt>
      <TextButton onPress={onDelete} style={{ marginTop: 10 }}>이 invoice 지우기</TextButton>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { width: WIDTH, height: WIDTH * 1.29, overflow: 'hidden', backgroundColor: color.white, boxShadow: '0 12px 28px rgba(29,43,42,0.28)' },
  light: { position: 'absolute', left: 0, right: 0, top: 0, height: 32, backgroundColor: '#FFD84F', opacity: 0.55 },
});
