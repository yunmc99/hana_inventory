import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { api } from '../api/session';

export type PhotoProps = { /** A photo the server keeps, or one on this phone that is not sent yet. */ id?: string; uri?: string; label: string; style?: StyleProp<ImageStyle> };

export const Photo = ({ id, uri, label, style }: PhotoProps) => <Image source={uri ? { uri } : api.file(id!)} role="img" accessibilityLabel={label} style={style} />;
