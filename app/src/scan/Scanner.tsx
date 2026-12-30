import type { ProductDetail, ProductRow } from '@hana/core';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lookUp, useScanned } from '../api/hooks';
import { BindAsk } from './BindAsk';
import { Finder } from './Finder';
import { TypeCode } from './TypeCode';
import { Unknown } from './Unknown';
import type { Way } from '../product/open';
import { Icon, type IconName } from '../ui/Icon';
import { useBackKey } from '../ui/back';
import { IconButton } from '../ui/Press';
import { MenuButton, OfflineBand } from '../ui/Screen';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title, Txt } from '../ui/Txt';

/** How long the name stays over the picture, so the person sees which one was found. */
const SHOW = 500;

type Props = {
  way: Way;
  onProduct: (product: ProductDetail) => void;
  /** Set when the camera covers another screen. */
  close?: { label: string; icon?: IconName; go: () => void };
  /** The shelf that goods are being added to. */
  adding?: string;
  /** Something is asked over the camera, so it must not read on. */
  paused?: boolean;
};

/** The camera with everything that can follow a barcode: a product, a new one, or a question where it belongs. */
export function Scanner({ way, onProduct, close, adding, paused = false }: Props) {
  useBackKey(close?.go);
  const router = useRouter();
  const toast = useToast();
  const { top } = useSafeAreaInsets();
  const shown = useIsFocused();
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [asking, setAsking] = useState<ProductRow | null>(null);
  // Once the barcode is on a product, on this phone or another, the camera is free again.
  const scanned = useScanned(code).data;
  const unknown = code && scanned?.product === null ? { code, suggest: scanned.suggest, fromInvoice: scanned.fromInvoice } : null;

  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const look = async (raw: string, seen: boolean) => {
    setBusy(true);
    setProblem(null);
    setCode(null);
    try {
      const { product } = await lookUp(raw);
      setTyping(false);
      if (!product) {
        setCode(raw);
        setBusy(false);
        return;
      }
      const open = () => {
        setName(null);
        setBusy(false);
        onProduct(product);
      };
      if (!seen) return open();
      setName(product.name);
      leaving.current = setTimeout(open, SHOW);
    } catch (error) {
      setBusy(false);
      // The panel for typing covers the notes at the bottom.
      if (seen) toast.show((error as Error).message);
      else setProblem((error as Error).message);
    }
  };

  const bare = () => {
    setTyping(false);
    router.push({ pathname: '/scan/new', params: way });
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#2A211A' }}>
      <Finder shown={shown} active={shown && !typing && !busy && !unknown && !paused} onCode={(raw) => look(raw, true)} onType={() => setTyping(true)} onBare={adding ? bare : undefined} />
      <Title style={styles.unseen}>바코드 스캔</Title>
      {!unknown && close && <IconButton icon={close.icon ?? 'back'} label={close.label} tint={color.white} onPress={close.go} style={[styles.round, { position: 'absolute', left: 12, top: top + 12 }]} />}
      {!unknown && <MenuButton tint={color.white} style={[styles.round, { position: 'absolute', right: 12, top: top + 12 }]} />}
      {!unknown && adding && (
        <View style={[styles.adding, { top: top + 12 }]}>
          <View style={styles.pill}><Txt size={18} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>{adding}에 추가하는 중</Txt></View>
        </View>
      )}
      <View style={{ position: 'absolute', left: 0, right: 0, top: top + 76 }}><OfflineBand /></View>
      {name && (
        <View role="status" aria-live="polite" style={styles.found}>
          <View style={styles.pill}>
            <Icon name="check" size={24} width={2.6} />
            <Txt size={20} weight={800} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Txt>
          </View>
        </View>
      )}
      {unknown && (
        <Unknown
          code={unknown.code}
          suggest={unknown.suggest}
          fromInvoice={unknown.fromInvoice}
          onClose={() => setCode(null)}
          onNew={() => router.push({ pathname: '/scan/new', params: { code: unknown.code, ...way } })}
          onBind={() => router.push({ pathname: '/scan/bind', params: { code: unknown.code, ...way } })}
          onSuggest={() => setAsking(unknown.suggest)}
        />
      )}
      {typing && <TypeCode busy={busy} problem={problem} onFind={(raw) => look(raw, false)} onClose={() => (setTyping(false), setProblem(null))} onNew={bare} />}
      {asking && unknown && <BindAsk product={asking} what={{ code: unknown.code }} way={way} onClose={() => setAsking(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(20,28,32,0.55)' },
  found: { position: 'absolute', left: 16, right: 16, top: '65%', alignItems: 'center' },
  adding: { position: 'absolute', left: 74, right: 74, alignItems: 'center' },
  pill: { minHeight: 52, maxWidth: '100%', paddingHorizontal: 20, borderRadius: 26, backgroundColor: color.yellow, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
