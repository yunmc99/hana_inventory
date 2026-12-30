import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';
import { NoEye } from './NoEye';

export type EyeProps = { /** This screen is the one being looked at. */ shown: boolean; /** Another photo may be taken now. */ active: boolean; hint: string; onPhoto: (uri: string) => void; onPick: () => void; onError: (error: Error) => void };

/** The whole screen is the camera. Nobody has to line the paper up. */
export function Eye({ shown, active, hint, onPhoto, onPick, onError }: EyeProps) {
  const { bottom } = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const [flash, setFlash] = useState(false);
  const [taking, setTaking] = useState(false);
  const camera = useRef<CameraView>(null);
  const asked = useRef(false);

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    ask();
  }, [permission, ask]);

  async function shoot() {
    setTaking(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 160);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 1 });
      if (photo) onPhoto(photo.uri);
    } catch (error) {
      onError(error as Error);
    } finally {
      setTaking(false);
    }
  }

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <NoEye
        title="카메라를 쓸 수 없어요"
        reason="invoice를 찍으려면 카메라를 허용해 주세요. 찍어 둔 사진을 골라도 돼요."
        hint={hint}
        disabled={!active}
        onPick={onPick}
        allow={permission.canAskAgain ? { name: '카메라 허용', go: ask } : { name: '설정 열기', go: () => Linking.openSettings() }}
      />
    );
  }
  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Android keeps the camera running behind other screens unless it is taken away. */}
      {shown && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" animateShutter={false} />}
      <View style={[styles.floor, { paddingBottom: bottom + 28 }]}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#0E1417" stopOpacity={0} />
              <Stop offset="0.46" stopColor="#0E1417" stopOpacity={0.86} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#dusk)" />
        </Svg>
        <Txt role="status" aria-live="polite" size={19} weight={700} tint={color.white} center>{hint}</Txt>
        <Press accessibilityLabel="찍기" disabled={!active || taking} onPress={shoot} style={[styles.shutter, (!active || taking) && { opacity: 0.4 }]}>
          <View style={styles.button} />
        </Press>
      </View>
      {flash && <View style={[StyleSheet.absoluteFill, { backgroundColor: color.white, opacity: 0.85 }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 70, paddingHorizontal: 18, gap: 18, alignItems: 'center' },
  shutter: { width: 84, height: 84, padding: 6, borderRadius: 42, borderWidth: 4, borderColor: color.white },
  button: { flex: 1, borderRadius: 36, backgroundColor: color.white },
});
