import type { PhotoAdded } from '@hana/core';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBackKey } from '../ui/back';
import { Pill } from '../ui/Press';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

const WORDS = {
  blurry: ['흐리게 찍혔어요', '종이를 평평하게 펴고 밝은 곳에서 다시 찍어 주세요. 그대로 써도 못 읽은 줄은 나중에 알려드려요.'],
  dark: ['어둡게 찍혔어요', '밝은 곳에서 다시 찍어 주세요. 그대로 써도 못 읽은 줄은 나중에 알려드려요.'],
} as const;

/** A photo that will be hard to read, with the place where it is. */
export function Blurry({ uri, photo, onAgain, onKeep }: { uri: string; photo: PhotoAdded; onAgain: () => void; onKeep: () => void }) {
  useBackKey(onAgain);
  const { top, bottom } = useSafeAreaInsets();
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [title, words] = WORDS[photo.problem!];
  const scale = Math.min(room.width / photo.width, room.height / photo.height);
  const [width, height] = [photo.width * scale, photo.height * scale];
  const { area } = photo;
  const spot = area && { left: area.x * width, top: area.y * height, width: area.w * width, height: area.h * height };
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#29343A', paddingTop: top + 12 }]}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', marginBottom: -14 }} onLayout={(e) => setRoom(e.nativeEvent.layout)}>
        {scale > 0 && (
          <View style={{ width, height }}>
            <Image source={{ uri }} style={StyleSheet.absoluteFill} role="img" accessibilityLabel="찍은 사진" />
            {spot && (
              <>
                <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
                  <Rect x={spot.left + 2} y={spot.top + 2} width={Math.max(0, spot.width - 4)} height={Math.max(0, spot.height - 4)} rx={6} fill="none" stroke="#FF8A73" strokeWidth={4} strokeDasharray="10 8" />
                </Svg>
                <View style={[styles.mark, { left: Math.min(spot.left + 8, Math.max(0, width - 170)), top: Math.max(4, spot.top - 17) }]}><Txt weight={700} tint={color.white}>여기를 못 읽어요</Txt></View>
              </>
            )}
          </View>
        )}
      </View>
      <View role="alertdialog" aria-label={title} style={[styles.sheet, { paddingBottom: bottom + 22 }]}>
        <Title size={27}>{title}</Title>
        <Txt size={18} tint={color.soft} line={1.55} style={{ marginTop: 6, marginBottom: 20 }}>{words}</Txt>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pill tone="light" onPress={onKeep} style={{ width: 136 }}>이대로 쓰기</Pill>
          <Pill onPress={onAgain} style={{ flex: 1 }}>다시 찍기</Pill>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { position: 'absolute', paddingVertical: 4, paddingHorizontal: 13, borderRadius: 16, backgroundColor: '#A32812' },
  sheet: { paddingTop: 24, paddingHorizontal: 20, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: color.white },
});
