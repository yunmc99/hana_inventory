import type { Choice } from '@hana/core';
import { createDraft } from './draft';

const box = (qty: number): Choice => ({ supplierItemId: 'i', qty, unit: 'box' });

function setUp(send?: (id: string, choice: Choice) => Promise<unknown>) {
  const sent: string[] = [];
  const waiting: (() => void)[] = [];
  const draft = createDraft({
    send: send ?? ((id, choice) => (sent.push(`${id} ${choice.qty}`), new Promise<void>((done) => waiting.push(done)))),
    reread: async () => void sent.push('reread'),
  });
  const answer = async () => {
    waiting.shift()!();
    await new Promise((done) => setTimeout(done));
  };
  return { sent, draft, answer };
}

test('빨리 여러 번 바꾸면 하나씩 보내고, 그 사이 것은 마지막만 보낸다', async () => {
  const { sent, draft, answer } = setUp();
  const all = [1, 2, 3, 4].map((n) => draft.pick('a', box(n)));
  expect(draft.now().a).toEqual(box(4));
  expect(sent).toEqual(['a 1']);
  await answer();
  expect(sent).toEqual(['a 1', 'a 4']);
  await answer();
  await Promise.all(all);
  expect(sent).toEqual(['a 1', 'a 4', 'reread']);
  expect(draft.now()).toEqual({});
});

test('거절되면 그 상품만 서버에 있는 대로 돌아가고 이유를 알려준다', async () => {
  const { draft } = setUp(async (id) => {
    if (id === 'a') throw new Error('거래를 중지한 거래처예요.');
  });
  const [a, b] = [draft.pick('a', box(1)), draft.pick('b', box(2))];
  await expect(a).rejects.toThrow('거래를 중지한 거래처예요.');
  await b;
  expect(draft.now()).toEqual({});
});

test('저장이 끝나기를 기다릴 수 있다', async () => {
  const { sent, draft, answer } = setUp();
  const said = jest.fn();
  void draft.pick('a', box(1));
  const done = draft.settled().then(said);
  await Promise.resolve();
  expect(said).not.toHaveBeenCalled();
  await answer();
  await done;
  expect(sent).toEqual(['a 1', 'reread']);
});
