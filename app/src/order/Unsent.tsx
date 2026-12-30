import { useRouter } from 'expo-router';
import { useCart } from '../api/hooks';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';

/** An order that did not surely go out must not be forgotten. It stays in sight until someone settles it. */
export function Unsent() {
  const router = useRouter();
  const open = useCart().data?.orders.filter((o) => o.state === 'failed' || o.state === 'unsure') ?? [];
  const [first] = open;
  if (!first) return null;
  const words = open.length > 1 ? `발주 ${open.length}개가 안 갔거나, 갔는지 몰라요` : first.state === 'failed' ? `${first.supplier} 발주가 안 갔어요` : `${first.supplier} 발주가 갔는지 몰라요`;
  return (
    <Press onPress={() => router.push('/order/cart')} style={{ minHeight: 56, paddingVertical: 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: color.warnGround }}>
      <Txt weight={700} tint={color.warn} style={{ flexShrink: 1 }}>{words}</Txt>
      <Txt weight={700} tint={color.warn} style={{ textDecorationLine: 'underline' }}>보기</Txt>
    </Press>
  );
}
