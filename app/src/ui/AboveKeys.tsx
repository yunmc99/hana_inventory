import { KeyboardAvoidingView, type KeyboardAvoidingViewProps } from 'react-native';

/** Keeps what is at the bottom above the keyboard. Newer Android versions draw the app behind it too, not only the iPhone. */
export const AboveKeys = ({ style, ...rest }: KeyboardAvoidingViewProps) => <KeyboardAvoidingView behavior="padding" style={[{ flex: 1 }, style]} {...rest} />;
