import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart, useDashboard } from '../../../src/api/hooks';
import { ProductPicture } from '../../../src/art/ProductPicture';
import { Pill } from '../../../src/ui/Press';
import { Footer, MenuButton } from '../../../src/ui/Screen';
import { color } from '../../../src/ui/theme';
import { Title, Txt } from '../../../src/ui/Txt';

const Box = () => (
  <Svg width={230} height={230} viewBox="0 0 250 250" aria-hidden>
    <Path d="M12 96H200V246H12Z" fill={color.carton} />
    <Path d="M200 96L240 66V214L200 246Z" fill="#B5823F" />
    <Path d="M12 96L52 66H240L200 96Z" fill="#EFCB97" />
    <Path d="M88 96L128 66H154L116 96Z" fill="#FBE9C9" />
    <Path d="M88 96H116V136H88Z" fill="#FBE9C9" />
    <Path d="M34 214H84M34 200H62" stroke="#A87634" strokeWidth={7} strokeLinecap="round" />
    <Path d="M168 222V188M154 202L168 188L182 202" stroke="#A87634" strokeWidth={7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export default function Sent() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const { order, supplierId, supplier, count, via } = useLocalSearchParams<{ order: string; supplierId: string; supplier: string; count: string; via: string }>();
  const goods = useDashboard().data?.coming.find((o) => o.orderId === order)?.lines ?? [];
  const cart = useCart().data;
  // An order that may have gone out has to be settled on the page before.
  const stuck = new Set(cart?.orders.filter((o) => o.state === 'unsure' || o.state === 'sending').map((o) => o.supplierId));
  const left = cart?.suppliers.filter((s) => s.supplierId !== supplierId) ?? [];
  const next = left.find((s) => !stuck.has(s.supplierId));
  return (
    <View style={{ flex: 1, backgroundColor: color.air }}>
      <MenuButton style={{ position: 'absolute', top: top + 10, right: 8, zIndex: 1 }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 40, paddingHorizontal: 24, paddingBottom: 32, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ height: 76, marginBottom: -44, flexDirection: 'row', alignItems: 'flex-end' }}>
          {goods.slice(0, 3).map((l) => <ProductPicture key={l.lineId} product={{ ...l, id: l.productId }} width={64} />)}
        </View>
        <Box />
        <Title size={30} style={{ marginTop: 28, textAlign: 'center' }}>{`${supplier}에 ${via === 'copy' ? '발주했어요' : '보냈어요'}`}</Title>
        <Txt size={19} center style={{ marginTop: 8 }}>{`${count}가지를 발주했어요.`}</Txt>
        {cart && (left.length ? (
          <Txt size={19} center>{`이제 ${left.length}곳 남았어요.`}</Txt>
        ) : (
          <>
            <Txt size={19} center>모두 보냈어요.</Txt>
            <Txt size={19} center>대시보드의 “오는 중”에서 볼 수 있어요.</Txt>
          </>
        ))}
      </ScrollView>
      <Footer>
        <Pill tone="light" style={next ? { width: 112 } : { flex: 1 }} onPress={() => router.dismissTo('/order/cart')}>발주서</Pill>
        {next ? (
          <Pill style={{ flex: 1 }} onPress={() => router.replace({ pathname: '/order/mail', params: { supplier: next.supplierId } })}>다음 회사 확인하기</Pill>
        ) : (
          <Pill style={{ flex: 1.6 }} onPress={() => router.dismissTo({ pathname: '/', params: { tab: 'coming' } })}>대시보드로</Pill>
        )}
      </Footer>
    </View>
  );
}
