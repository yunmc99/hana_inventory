import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { goBack } from '../ui/back';
import { Icon } from '../ui/Icon';
import { Pill } from '../ui/Press';
import { Footer } from '../ui/Screen';
import { color } from '../ui/theme';
import { Title } from '../ui/Txt';

/** The end of one of the first jobs. */
export function AllDone({ title }: { title: string }) {
  const router = useRouter();
  return (
    <>
      <View style={styles.middle}>
        <View style={styles.round}><Icon name="check" size={40} width={2.6} tint={color.white} /></View>
        <Title size={27} center>{title}</Title>
      </View>
      <Footer>
        <Pill height={62} size={21} style={{ flex: 1 }} onPress={() => goBack(router, '/settings')}>설정으로</Pill>
      </Footer>
    </>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 60, paddingHorizontal: 24, backgroundColor: color.air },
  round: { width: 76, height: 76, borderRadius: 38, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
});
