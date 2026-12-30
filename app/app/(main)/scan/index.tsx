import { useRouter } from 'expo-router';
import { Scanner } from '../../../src/scan/Scanner';

export default function Scan() {
  const router = useRouter();
  return <Scanner from="scan" onProduct={({ id }) => router.push({ pathname: '/product/[id]', params: { id, from: 'scan' } })} />;
}
