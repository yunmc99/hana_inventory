import { useEffect, useState } from 'react';
import { useSimilar } from '../api/hooks';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';

/** Warns while the name is typed, before the same product gets a second stock count. */
export function Alike({ name, size, onPress }: { name: string; size: string; onPress: () => void }) {
  const [asked, setAsked] = useState({ name: '', size: '' });
  useEffect(() => {
    const timer = setTimeout(() => setAsked({ name: name.trim(), size: size.trim() }), 300);
    return () => clearTimeout(timer);
  }, [name, size]);
  const similar = useSimilar(asked.name, asked.size).data;
  if (!name.trim() || !asked.name || !similar?.length) return null;
  return (
    <Press accessibilityLabel="비슷한 상품이 있어요" onPress={onPress} style={{ paddingVertical: 12, paddingHorizontal: 20, backgroundColor: color.yellow }}>
      <Txt weight={700}>비슷한 상품이 있어요</Txt>
      <Txt numberOfLines={1}>{similar.slice(0, 2).map((p) => p.name).join(', ')}</Txt>
      <Txt weight={700} style={{ marginTop: 2, textDecorationLine: 'underline' }}>같은 상품이면 묶기</Txt>
    </Press>
  );
}
