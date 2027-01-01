import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Box } from './Box';
import { Controls } from './Controls';
import type { FinderProps } from './Finder';
import { NoCamera } from './NoCamera';
import { useBars } from './useBars';
import { useSeen } from './useSeen';
import { useVideo } from './useVideo';

const WHY = {
  refused: { title: '카메라를 쓸 수 없어요', reason: '바코드를 찍으려면 카메라를 허용해 주세요. 다시 묻지 않으면 앱을 껐다가 켜 주세요. 번호를 적어서 찾아도 돼요.' },
  none: { title: '번호로 찾기', reason: '여기에는 쓸 수 있는 카메라가 없어요. 바코드 아래 번호를 적어 주세요.' },
};

/** The same camera screen in a browser, where the picture is a video and the barcodes are read by our own program. */
export function Finder({ shown, active, onCode, onType, onBare }: FinderProps) {
  const video = useRef<HTMLVideoElement>(null);
  const { view, box, see, onLayout } = useSeen(active, onCode);
  const { track, trouble, again } = useVideo(video, shown);
  useBars(video, active && !!track, see);
  const [torch, setTorch] = useState(false);
  // Only some browsers can switch the light on.
  const light = !!(track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch;
  useEffect(() => setTorch(false), [track]);
  const toggle = () => track!.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).then(() => setTorch(!torch), () => {});

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {shown && <video ref={video} muted playsInline aria-hidden style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} />}
      {trouble ? (
        <NoCamera {...WHY[trouble]} onType={onType} onBare={onBare} allow={trouble === 'refused' ? { name: '카메라 켜기', go: again } : undefined} />
      ) : (
        <>
          <Box corners={box} view={view} />
          <Controls hint={track ? '바코드가 화면에 보이면 바로 찾아요' : '카메라를 써도 되는지 물으면 "허용"을 눌러 주세요'} onType={onType} onBare={onBare} torch={light ? { on: torch, toggle } : undefined} />
        </>
      )}
    </View>
  );
}
