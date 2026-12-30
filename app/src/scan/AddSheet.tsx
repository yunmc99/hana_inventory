import { View } from 'react-native';
import { Pill } from '../ui/Press';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { Title, Txt } from '../ui/Txt';

type Props = { place: string; onScan: () => void; onBare: () => void; onClose: () => void };

/** The two ways to put goods on the shelf that is being looked at. */
export const AddSheet = ({ place, onScan, onBare, onClose }: Props) => (
  <Sheet label="상품 추가" onClose={onClose}>
    <Title size={25} style={{ marginBottom: 18 }}>{place}에 상품 추가</Title>
    <View style={{ gap: 10 }}>
      <Pill icon="scan" height={62} onPress={onScan}>바코드 스캔</Pill>
      <Pill tone="light" height={62} onPress={onBare}>바코드 없이 넣기</Pill>
    </View>
    <Txt size={16} tint={color.muted} center line={1.5} style={{ marginTop: 14 }}>이미 다른 카테고리에 있는 상품이면 옮길지 물어봐요</Txt>
  </Sheet>
);
