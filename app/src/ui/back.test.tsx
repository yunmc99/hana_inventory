import { expect, jest, test } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { useBackKey } from './back';

test('안드로이드 뒤로 버튼은 열려 있는 카메라만 닫는다', async () => {
  const listen = jest.spyOn(BackHandler, 'addEventListener');
  const remove = jest.fn();
  listen.mockReturnValue({ remove });
  const close = jest.fn();
  const { rerender, unmount } = await renderHook(({ go }: { go?: () => void }) => useBackKey(go), { initialProps: { go: undefined } as { go?: () => void } });
  expect(listen).not.toHaveBeenCalled();
  await rerender({ go: close });
  // Answering true keeps the button from leaving the screen as well.
  expect(listen.mock.calls[0]![1]({} as never)).toBe(true);
  expect(close).toHaveBeenCalledTimes(1);
  await unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});
