import { useState } from 'react';
import { View } from 'react-native';
import { IconButton, Pill } from '../ui/Press';
import { Sheet } from '../ui/Sheet';
import { color } from '../ui/theme';
import { useToast } from '../ui/Toast';
import { Title } from '../ui/Txt';
import { takePhoto } from './photo';

/** A round camera button on the picture. */
export function PhotoButton({ has, onPhoto }: { has: boolean; onPhoto: (uri: string) => void }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const name = has ? '사진 바꾸기' : '사진 넣기';
  // The panel closes only after the camera has closed. An iPhone cannot open one while it is closing the other.
  const take = async (from: 'camera' | 'album') => {
    try {
      const uri = await takePhoto(from);
      if (uri) onPhoto(uri);
    } catch (error) {
      toast.show((error as Error).message);
    } finally {
      setOpen(false);
    }
  };
  return (
    <>
      <IconButton icon="camera" size={24} label={name} tint={color.white} onPress={() => setOpen(true)} style={{ borderRadius: 24, backgroundColor: color.ink }} />
      {open && (
        <Sheet label={name} onClose={() => setOpen(false)}>
          <Title size={25} style={{ marginBottom: 16 }}>{name}</Title>
          <View style={{ gap: 10 }}>
            <Pill icon="camera" height={60} onPress={() => take('camera')}>사진 찍기</Pill>
            <Pill tone="light" height={60} onPress={() => take('album')}>앨범에서 고르기</Pill>
          </View>
        </Sheet>
      )}
    </>
  );
}
