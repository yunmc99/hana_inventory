import type { FinderProps } from './Finder';
import { NoCamera } from './NoCamera';

/** The camera belongs to the phone app. In a browser the number under the bars is typed. */
export const Finder = ({ onType, onBare }: FinderProps) => <NoCamera title="번호로 찾기" reason="카메라 스캔은 휴대폰 앱에서 돼요. 여기서는 바코드 아래 번호를 적어 주세요." onType={onType} onBare={onBare} />;
