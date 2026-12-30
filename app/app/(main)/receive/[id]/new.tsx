import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useInvoice } from '../../../../src/api/hooks';
import { NewProduct } from '../../../../src/receive/NewProduct';
import { goBack } from '../../../../src/ui/back';
import { Empty, Loaded } from '../../../../src/ui/Loaded';
import { Pill } from '../../../../src/ui/Press';
import { color } from '../../../../src/ui/theme';

/** Adds the goods of one line of an invoice as a new product. */
export default function NewFromLine() {
  const router = useRouter();
  const { id, line: lineId } = useLocalSearchParams<{ id: string; line: string }>();
  const back = () => goBack(router, `/receive/${id}`);
  return (
    <View style={{ flex: 1, backgroundColor: color.white }}>
      <Loaded query={useInvoice(id)}>
        {(v) => {
          const line = v.lines.find((l) => l.id === lineId);
          return line ? <NewProduct invoice={v} line={line} back={back} /> : <Empty title="없는 줄이에요"><Pill style={{ marginTop: 20, alignSelf: 'center', paddingHorizontal: 28 }} onPress={back}>돌아가기</Pill></Empty>;
        }}
      </Loaded>
    </View>
  );
}
