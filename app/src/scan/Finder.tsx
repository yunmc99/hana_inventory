import { type BarcodeType, CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Box } from './Box';
import { Controls } from './Controls';
import { NoCamera } from './NoCamera';
import { cornersOf } from './pickCode';
import { useSeen } from './useSeen';

export type FinderProps = { /** This screen is the one being looked at. */ shown: boolean; /** Ready for the next barcode. */ active: boolean; onCode: (code: string) => void; onType: () => void; onBare?: () => void };

const KINDS: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'code128'];

/** The whole screen is the camera. It reads any barcode it sees; nobody has to line it up. */
export function Finder({ shown, active, onCode, onType, onBare }: FinderProps) {
  const [permission, ask] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const { view, box, see, onLayout } = useSeen(active, onCode);
  const asked = useRef(false);

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    ask();
  }, [permission, ask]);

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
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {/* Android keeps the camera running behind other screens unless it is taken away. */}
      {shown && <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: KINDS }} onBarcodeScanned={active ? (found) => see({ data: found.data, corners: cornersOf(found) }) : undefined} />}
      <Box corners={box} view={view} />
      <Controls hint="바코드가 화면에 보이면 바로 찾아요" onType={onType} onBare={onBare} torch={{ on: torch, toggle: () => setTorch(!torch) }} />
    </View>
  );
}
