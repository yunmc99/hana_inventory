import { act, render, screen } from '@testing-library/react-native';
import { DeviceEventEmitter, Platform, StyleSheet, Text } from 'react-native';
import { AboveKeys } from './AboveKeys';

// From Android 15 on, an app is drawn behind the keyboard as well. Without this the save button is out of reach.
test('안드로이드에서도 자판이 올라오면 아래 단추가 그 위로 올라간다', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await render(<AboveKeys testID="page"><Text>저장</Text></AboveKeys>);
  const page = () => screen.getByTestId('page');
  await act(async () => page().props.onLayout({ persist() {}, nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } } }));
  await act(async () => void DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 } }));
  expect(StyleSheet.flatten(page().props.style).paddingBottom).toBe(300);
});
