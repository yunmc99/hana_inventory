import type { ProductRow } from '@hana/core';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lookUp, useScanned } from '../../../src/api/hooks';
import { BindAsk } from '../../../src/scan/BindAsk';
import { Finder } from '../../../src/scan/Finder';
import { TypeCode } from '../../../src/scan/TypeCode';
import { Unknown } from '../../../src/scan/Unknown';
import { Icon } from '../../../src/ui/Icon';
import { MenuButton, OfflineBand } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

/** How long the name stays over the picture, so the person sees which one was found. */
const SHOW = 500;

export default function Scan() {
  const router = useRouter();
  const toast = useToast();
  const { top } = useSafeAreaInsets();
  const shown = useIsFocused();
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [asking, setAsking] = useState<ProductRow | null>(null);
  // Once the barcode is on a product, on this phone or another, the camera is free again.
  const scanned = useScanned(code).data;
  const unknown = code && scanned?.product === null ? { code, suggest: scanned.suggest } : null;

  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const look = async (raw: string, seen: boolean) => {
    setBusy(true);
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
        router.push({ pathname: '/product/[id]', params: { id: product.id, from: 'scan' } });
      };
      if (!seen) return open();
      setName(product.name);
      leaving.current = setTimeout(open, SHOW);
    } catch (error) {
      setBusy(false);
      toast.show((error as Error).message);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#2A211A' }}>
      <Finder shown={shown} active={shown && !typing && !busy && !unknown} onCode={(raw) => look(raw, true)} onType={() => setTyping(true)} />
      <Title style={styles.unseen}>바코드 스캔</Title>
      {!unknown && <MenuButton tint={color.white} style={[styles.round, { position: 'absolute', right: 12, top: top + 12 }]} />}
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
          onClose={() => setCode(null)}
          onNew={() => router.push({ pathname: '/scan/new', params: { code: unknown.code } })}
          onBind={() => router.push({ pathname: '/scan/bind', params: { code: unknown.code, from: 'scan' } })}
          onSuggest={() => setAsking(unknown.suggest)}
        />
      )}
      {typing && <TypeCode busy={busy} onFind={(raw) => look(raw, false)} onClose={() => setTyping(false)} onNew={() => (setTyping(false), router.push('/scan/new'))} />}
      {asking && unknown && <BindAsk product={asking} what={{ code: unknown.code }} from="scan" onClose={() => setAsking(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(20,28,32,0.55)' },
  found: { position: 'absolute', left: 16, right: 16, top: '65%', alignItems: 'center' },
  pill: { minHeight: 52, maxWidth: '100%', paddingLeft: 16, paddingRight: 22, borderRadius: 26, backgroundColor: color.yellow, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
