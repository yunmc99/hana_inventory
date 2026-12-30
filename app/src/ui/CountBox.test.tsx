import { fireEvent, render, screen } from '@testing-library/react-native';
import { useCount } from '../stock/useCount';
import { CountBox } from './CountBox';
import { Txt } from './Txt';

function Try({ stock, perBox }: { stock: number | null; perBox: number | null }) {
  const count = useCount(stock);
  return (
    <>
      <CountBox count={count} perBox={perBox} />
      <Txt testID="change">{JSON.stringify(count.change)}</Txt>
    </>
  );
}
const box = () => screen.getByLabelText('지금 개수');
const change = () => JSON.parse(screen.getByTestId('change').props.children);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

test('개수 칸: "1,240"은 받고, 빈 칸이면 저장할 것이 없고, "12.5"는 이유가 나온다', async () => {
  await render(<Try stock={3} perBox={null} />);
  await fireEvent.changeText(box(), '1,240');
  expect(change()).toEqual({ set: 1240 });
  await fireEvent.changeText(box(), '');
  expect(change()).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  await fireEvent.changeText(box(), '12.5');
  expect(change()).toBeNull();
  expect(screen.getByText('개수는 숫자로만 넣어 주세요')).toBeTruthy();
  await fireEvent.changeText(box(), '1000000');
  expect(change()).toBeNull();
  expect(screen.getByText('999,999개까지만 넣을 수 있어요')).toBeTruthy();
});

test('+1박스를 누르면 박스당 개수만큼 늘고, 박스당 개수를 모르면 그 버튼이 없다', async () => {
  const { rerender } = await render(<Try stock={1200} perBox={40} />);
  expect(screen.getByText('30박스, 1박스에 40개')).toBeTruthy();
  await press('1박스 더하기');
  await press('1개 더하기');
  expect(box().props.value).toBe('1,241');
  expect(screen.getByText('31박스 1개, 1박스에 40개')).toBeTruthy();
  await press('1박스 빼기');
  expect(box().props.value).toBe('1,201');
  await rerender(<Try stock={1200} perBox={null} />);
  expect(screen.queryByRole('button', { name: '1박스 더하기' })).toBeNull();
  expect(screen.getByRole('button', { name: '1개 더하기' })).toBeTruthy();
});

test('버튼으로만 고치면 더할 만큼을 보내고, 그 사이 다른 휴대폰이 바꾼 개수를 덮지 않는다', async () => {
  const { rerender } = await render(<Try stock={10} perBox={null} />);
  await press('1개 더하기');
  await press('1개 더하기');
  expect(change()).toEqual({ add: 2 });
  await rerender(<Try stock={7} perBox={null} />);
  expect(box().props.value).toBe('9');
  expect(change()).toEqual({ add: 2 });
});

test('숫자를 넣고 버튼을 누르면 넣은 숫자에서 움직인다', async () => {
  await render(<Try stock={10} perBox={null} />);
  await fireEvent.changeText(box(), '20');
  await press('1개 빼기');
  expect(change()).toEqual({ set: 19 });
});

test('아무것도 안 고치고 저장하면 지금 개수가 맞다고 센 것이 되고, 0 아래로는 안 내려간다', async () => {
  await render(<Try stock={1} perBox={null} />);
  expect(change()).toEqual({ set: 1 });
  await press('1개 빼기');
  await press('1개 빼기');
  expect(box().props.value).toBe('0');
  expect(change()).toEqual({ add: -1 });
});

test('안 센 상품은 빈 칸으로 시작하고, 버튼을 누르면 0부터 센다', async () => {
  await render(<Try stock={null} perBox={null} />);
  expect(box().props.value).toBe('');
  expect(change()).toBeNull();
  await press('1개 더하기');
  expect(change()).toEqual({ set: 1 });
});

test('안 센 상품에 0개라고 말하지 않는다', async () => {
  await render(<Try stock={null} perBox={4} />);
  expect(screen.getByText('아직 안 셌어요, 1박스에 4개')).toBeTruthy();
  await press('1개 더하기');
  expect(screen.getByText('1개, 1박스에 4개')).toBeTruthy();
  await fireEvent.changeText(box(), '');
  expect(screen.getByText('개수를 넣어 주세요')).toBeTruthy();
});
