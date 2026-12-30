import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAct } from '../../../src/api/hooks';
import { sameId } from '../../../src/api/sameId';
import { api } from '../../../src/api/session';
import { Blurry } from '../../../src/receive/Blurry';
import { Eye } from '../../../src/receive/Eye';
import { pickPhotos, sendPage } from '../../../src/receive/file';
import { change, type Shot, stateOf } from '../../../src/receive/shots';
import { useOpenNew, usePdf } from '../../../src/receive/usePdf';
import { goBack } from '../../../src/ui/back';
import { IconButton, Pill, Press, TextButton } from '../../../src/ui/Press';
import { MenuButton, OfflineBand } from '../../../src/ui/Screen';
import { Sheet } from '../../../src/ui/Sheet';
import { color } from '../../../src/ui/theme';
import { useToast } from '../../../src/ui/Toast';
import { Title, Txt } from '../../../src/ui/Txt';

let made = 0;

/** Photographs an invoice page after page. With an `invoice` it takes only its one `page`. */
export default function Camera() {
  const router = useRouter();
  const toast = useToast();
  const shown = useIsFocused();
  const { top, bottom } = useSafeAreaInsets();
  /** `no` is the number printed on the page, when it is another one than its place. */
  const { invoice, page, no = page } = useLocalSearchParams<{ invoice?: string; page?: string; no?: string }>();
  const [shots, setShots] = useState<Shot[]>([]);
  const [looking, setLooking] = useState(false);
  const [done, setDone] = useState(false);
  const { bad, lost, ready } = stateOf(shots);
  const act = (what: Parameters<typeof change>[1]) => setShots((all) => change(all, what));
  const back = () => goBack(router, invoice ? `/receive/${invoice}` : '/receive');

  const send = ({ key, uri }: Shot) => sendPage(uri).then((sent) => act({ sent: key, ...sent }), (error: Error) => act({ lost: key, why: error.message }));
  const add = (uri: string) => {
    const shot = { key: ++made, uri };
    act({ add: shot });
    void send(shot);
  };
  const pick = async () => (await pickPhotos(!invoice)).forEach(add);

  const openNew = useOpenNew('replace');
  const pdf = usePdf(openNew);
  const [idOf] = useState(() => sameId());
  const save = useAct(
    (photoIds: string[]) =>
      invoice ? api.write<{ id?: string }>('PUT', `/api/invoices/${invoice}/pages/${page}`, { photoId: photoIds[0] }, idOf(photoIds)) : api.write<{ id?: string }>('POST', '/api/invoices', { photoIds }, idOf(photoIds)),
    { done: ({ id }) => (id ? openNew(id) : back()), failed: (error) => act({ lost: shots.at(-1)!.key, why: error.message }) },
  );
  const again = () => {
    save.reset();
    act({ again: lost!.key });
    if (!lost!.sent) void send(lost!);
  };
  useEffect(() => {
    if (ready && (done || invoice) && save.isIdle) save.mutate(ready);
  }, [!ready, done, save.isIdle]);

  const saving = done || (!!invoice && shots.length > 0);
  const hint = saving ? '사진을 보내고 있어요' : invoice ? `${no}번째 장이 다 보이게 찍어 주세요` : shots.length ? '다음 장이 있으면 이어서 찍어 주세요' : 'invoice가 다 보이게 찍어 주세요';
  return (
    <View style={{ flex: 1, backgroundColor: '#29343A' }}>
      <Title style={styles.unseen}>invoice 찍기</Title>
      <Eye shown={shown} active={!saving && !pdf.busy} hint={hint} onPhoto={add} onPick={pick} onError={() => toast.show('못 찍었어요. 다시 찍어 주세요.')} />
      <View style={[styles.top, { top: top + 12 }]}>
        <IconButton icon="close" label="닫기" tint={color.white} onPress={back} style={styles.round} />
        {!invoice && (
          <Press accessibilityLabel="PDF 올리기" accessibilityState={{ busy: pdf.busy }} disabled={pdf.busy || saving} onPress={pdf.pick} style={styles.pdf}>
            {pdf.busy ? <ActivityIndicator color={color.white} /> : <Txt size={18} weight={700} tint={color.white}>PDF 올리기</Txt>}
          </Press>
        )}
        <MenuButton tint={color.white} style={styles.round} />
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, top: top + 76 }}>
        <OfflineBand />
        {(lost || pdf.problem) && (
          <View role="alert" style={styles.lost}>
            <Txt weight={600} tint={color.warn} line={1.45} style={{ flex: 1 }}>{lost?.problem ?? pdf.problem}</Txt>
            {lost && <TextButton tint={color.warn} weight={700} onPress={again}>다시 보내기</TextButton>}
          </View>
        )}
      </View>
      {!invoice && shots.length > 0 && (
        <View style={[styles.bar, { bottom: bottom + 28 }]}>
          <Press accessibilityLabel={`찍은 사진 ${shots.length}장`} onPress={() => setLooking(true)} style={{ height: 84, flexDirection: 'row', alignItems: 'center' }}>
            {shots.slice(-3).map((s) => <Image key={s.key} source={{ uri: s.uri }} style={styles.thumb} />)}
            <Txt size={18} weight={700} tint={color.white} style={{ marginLeft: 42 }}>{shots.length}장</Txt>
          </Press>
          <Pill tone="yellow" height={56} busy={done} disabled={!!lost} onPress={() => setDone(true)} style={{ paddingHorizontal: 22 }}>다 찍음</Pill>
        </View>
      )}
      {looking && shots.length > 0 && (
        <Sheet label="찍은 사진" onClose={() => setLooking(false)}>
          <Title size={25}>찍은 사진 {shots.length}장</Title>
          <ScrollView style={{ marginTop: 14, maxHeight: 420 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {shots.map((s, i) => (
              <View key={s.key} style={{ width: 104 }}>
                <Image source={{ uri: s.uri }} style={{ width: 104, height: 136, backgroundColor: color.air }} />
                <TextButton label={`${i + 1}번째 사진 지우기`} onPress={() => act({ drop: s.key })}>지우기</TextButton>
              </View>
            ))}
          </ScrollView>
        </Sheet>
      )}
      {bad && (
        <Blurry
          uri={bad.uri}
          photo={bad.sent!}
          onKeep={() => act({ keep: bad.key })}
          onAgain={() => {
            setDone(false);
            act({ drop: bad.key });
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  top: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(20,28,32,0.55)' },
  pdf: { height: 52, minWidth: 128, paddingHorizontal: 22, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,28,32,0.62)' },
  lost: { minHeight: 56, paddingLeft: 20, paddingRight: 8, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.warnGround },
  bar: { position: 'absolute', left: 18, right: 18, height: 84, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', pointerEvents: 'box-none' },
  thumb: { width: 50, height: 65, marginRight: -30, borderRadius: 3, borderWidth: 2, borderColor: color.white },
});
