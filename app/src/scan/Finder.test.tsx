import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { Finder } from './Finder';

let mockCamera: { onBarcodeScanned?: (result: object) => void } | null = null;
let mockPermission = { granted: true, canAskAgain: true };
const mockAsk = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-haptics', () => ({ notificationAsync: async () => {}, NotificationFeedbackType: { Success: 'success' } }));
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockPermission, mockAsk],
  CameraView: (props: object) => {
    mockCamera = props;
    return null;
  },
}));

const see = (data: string, x: number, y: number) =>
  act(() => mockCamera!.onBarcodeScanned!({ data, cornerPoints: [{ x, y }, { x: x + 40, y }, { x: x + 40, y: y + 20 }, { x, y: y + 20 }], bounds: { origin: { x, y }, size: { width: 40, height: 20 } } }));
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

const onCode = jest.fn();
const finder = (active = true) => <Finder shown active={active} onCode={onCode} onType={() => {}} />;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockCamera = null;
  mockPermission = { granted: true, canAskAgain: true };
});
afterEach(() => jest.useRealTimers());

async function open() {
  const view = await render(finder());
  await act(() => view.root!.props.onLayout({ nativeEvent: { layout: { width: 390, height: 844 } } }));
  return view;
}

test('0.25초 동안 본 것 중 가운데 것 하나만 고른다', async () => {
  await open();
  await see('edge', 5, 30);
  await wait(100);
  await see('middle', 175, 410);
  expect(onCode).not.toHaveBeenCalled();
  await wait(160);
  expect(onCode.mock.calls).toEqual([['middle']]);
});

test('상품을 보고 돌아왔을 때 아직 앞에 있는 같은 상품은 다시 열지 않고, 치웠다 다시 대면 연다', async () => {
  const { rerender } = await open();
  await see('A', 175, 410);
  await wait(300);
  await rerender(finder(false));
  expect(mockCamera!.onBarcodeScanned).toBeUndefined();
  await wait(20_000);
  await rerender(finder(true));
  for (let i = 0; i < 5; i++) {
    await see('A', 175, 410);
    await wait(1000);
  }
  expect(onCode).toHaveBeenCalledTimes(1);
  await wait(2000);
  await see('A', 175, 410);
  await wait(300);
  expect(onCode).toHaveBeenCalledTimes(2);
});

test('카메라를 막아 두었으면 이유와 함께 설정을 열 수 있고, 처음이면 한 번만 묻는다', async () => {
  mockPermission = { granted: false, canAskAgain: false };
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  const { rerender } = await render(finder());
  expect(screen.getByText('카메라를 쓸 수 없어요')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: '설정 열기' }));
  expect(settings).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: '번호 직접 입력' })).toBeTruthy();
  expect(mockAsk).not.toHaveBeenCalled();
  mockPermission = { granted: false, canAskAgain: true };
  await rerender(finder());
  mockPermission = { ...mockPermission }; // what the phone answers after "not now"
  await rerender(finder());
  expect(mockAsk).toHaveBeenCalledTimes(1);
  settings.mockRestore();
});
