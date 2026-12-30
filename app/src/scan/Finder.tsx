import { type BarcodeScanningResult, type BarcodeType, CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { color } from '../ui/theme';
import { Controls } from './Controls';
import { NoCamera } from './NoCamera';
import { cornersOf, isLeftover, outline, pickCode, type Point, type Seen } from './pickCode';

export type FinderProps = { /** This screen is the one being looked at. */ shown: boolean; /** Ready for the next barcode. */ active: boolean; onCode: (code: string) => void; onType: () => void; onBare?: () => void };

const KINDS: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'code128'];
/** The camera reads barcodes one at a time, so wait a moment to see which others are in the picture. */
const GATHER = 250;

/** The whole screen is the camera. It reads any barcode it sees; nobody has to line it up. */
export function Finder({ shown, active, onCode, onType, onBare }: FinderProps) {
  const [permission, ask] = useCameraPermissions();
  const [view, setView] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState<Point[]>([]);
  const [torch, setTorch] = useState(false);
  const asked = useRef(false);
  const seen = useRef<Seen[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef<{ code: string; seen: number } | null>(null);

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    ask();
  }, [permission, ask]);

  useEffect(() => {
    if (!active) return;
    setBox([]);
    if (last.current) last.current.seen = Date.now();
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      seen.current = [];
    };
  }, [active]);

  const read = (result: BarcodeScanningResult) => {
    const now = Date.now();
    if (isLeftover(result.data, last.current, now)) {
      last.current!.seen = now;
      return;
    }
    seen.current = [...seen.current.filter((s) => s.data !== result.data), { data: result.data, corners: cornersOf(result) }];
    timer.current ??= setTimeout(() => {
      const best = pickCode(seen.current, view)!;
      last.current = { code: best.data, seen: Date.now() };
      setBox(outline(best.corners));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onCode(best.data);
    }, GATHER);
  };

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <NoCamera
        title="카메라를 쓸 수 없어요"
        reason="바코드를 찍으려면 카메라를 허용해 주세요. 번호를 적어서 찾아도 돼요."
        onType={onType}
        onBare={onBare}
        allow={permission.canAskAgain ? { name: '카메라 허용', go: ask } : { name: '설정 열기', go: () => Linking.openSettings() }}
      />
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setView(e.nativeEvent.layout)}>
      {/* Android keeps the camera running behind other screens unless it is taken away. */}
      {shown && <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: KINDS }} onBarcodeScanned={active ? read : undefined} />}
      {box.length > 0 && (
        <Svg width={view.width} height={view.height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Polygon points={box.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color.yellow} strokeWidth={6} strokeLinejoin="round" />
        </Svg>
      )}
      <Controls hint="바코드가 화면에 보이면 바로 찾아요" onType={onType} onBare={onBare} torch={{ on: torch, toggle: () => setTorch(!torch) }} />
    </View>
  );
}
