import type { EyeProps } from './Eye';
import { shootPage } from './file';
import { NoEye } from './NoEye';

/** Only phones and tablets have a camera worth opening. A computer would show its files twice. */
const handheld = () => matchMedia('(pointer: coarse)').matches;

/** A browser's own picture is too coarse for small print, so the phone's camera app takes the photo and hands it over. */
export const Eye = ({ active, hint, onPhoto, onPick, onError }: EyeProps) => {
  const shoot = () => shootPage().then((uri) => uri && onPhoto(uri), onError);
  return (
    <NoEye
      title="사진으로 넣기"
      reason={handheld() ? '한 장씩 찍거나, 찍어 둔 사진을 골라 주세요.' : '찍어 둔 사진을 골라 주세요.'}
      hint={hint}
      disabled={!active}
      onPick={onPick}
      allow={handheld() ? { name: '사진 찍기', go: shoot } : undefined}
    />
  );
};
