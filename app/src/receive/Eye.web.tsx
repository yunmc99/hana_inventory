import type { EyeProps } from './Eye';
import { NoEye } from './NoEye';

/** The camera belongs to the phone app. In a browser, photos that were taken before are chosen. */
export const Eye = ({ active, hint, onPick }: EyeProps) => (
  <NoEye title="사진으로 넣기" reason="촬영은 휴대폰 앱에서 돼요. 여기서는 찍어 둔 사진을 골라 주세요." hint={hint} disabled={!active} onPick={onPick} />
);
