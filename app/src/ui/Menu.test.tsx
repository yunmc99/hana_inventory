import { fireEvent, render, screen } from '@testing-library/react-native';
import { MENU, Menu } from './Menu';

test('메뉴는 대시보드, 재고, 스캔, 발주서, 입고, 거래처, 설정 순서', async () => {
  await render(<Menu items={MENU} current="/stock" onGo={() => {}} onClose={() => {}} />);
  expect(screen.getAllByRole('link').map((x) => x.props.accessibilityLabel)).toEqual(['대시보드', '재고', '스캔', '발주서', '입고', '거래처', '설정']);
  expect(screen.getByRole('link', { selected: true }).props.accessibilityLabel).toBe('재고');
});

test('메뉴를 누르면 닫히고 그 화면으로 간다', async () => {
  const [go, close] = [jest.fn(), jest.fn()];
  await render(<Menu items={MENU} current="/stock" onGo={go} onClose={close} />);
  await fireEvent.press(screen.getByRole('link', { name: '설정' }));
  expect(close).toHaveBeenCalled();
  expect(go).toHaveBeenCalledWith('/settings');
});
