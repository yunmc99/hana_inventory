import { ApiError, createApi } from './client';

const reply = (status: number, body: unknown, etag?: string) => ({ ok: status < 300, status, headers: new Headers(etag ? { etag } : {}), json: async () => body }) as Response;
/** Answers in order. A string is a broken connection. */
function server(...answers: (Response | string)[]) {
  const seen: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    seen.push({ url, method: init.method!, headers: init.headers as Record<string, string>, body: init.body as string });
    const next = answers.shift();
    if (typeof next === 'string' || !next) throw new TypeError(next ?? 'no answer left');
    return next;
  };
  const signedOut = jest.fn();
  const silent = jest.fn();
  let n = 0;
  const api = createApi({ baseUrl: 'http://shop', getToken: () => 'tok', onSignedOut: signedOut, onSilent: silent, fetch, newId: () => `id-${++n}`, wait: async () => {} });
  return { api, seen, signedOut, silent };
}
const id = (call: { headers: Record<string, string> }) => call.headers['x-request-id'];

test('토큰과 요청 번호를 붙여 보내고 답을 돌려준다', async () => {
  const { api, seen } = server(reply(200, { after: 3 }));
  await expect(api.write('POST', '/api/products/1/stock', { set: 3 })).resolves.toEqual({ after: 3 });
  expect(seen[0]).toEqual({
    url: 'http://shop/api/products/1/stock',
    method: 'POST',
    headers: { authorization: 'Bearer tok', 'content-type': 'application/json', 'x-request-id': 'id-1' },
    body: '{"set":3}',
  });
});

test('답이 안 와서 다시 보낼 때 x-request-id가 같다', async () => {
  const { api, seen } = server('timeout', reply(503, {}), reply(200, { ok: true }));
  await api.write('POST', '/api/x', { add: 1 });
  expect(seen.map(id)).toEqual(['id-1', 'id-1', 'id-1']);
});

test('끝까지 답이 없으면 알리고, 그 뒤에 누른 것은 새 번호로 보낸다', async () => {
  const { api, seen, silent } = server('x', 'x', 'x', reply(200, {}));
  await expect(api.write('POST', '/api/x', { add: 1 })).rejects.toMatchObject({ code: 'offline', message: '인터넷이 끊겼어요. 연결되면 다시 바꿀 수 있어요.' });
  expect(silent).toHaveBeenCalledTimes(3);
  // By then the person has seen the shop's numbers again, so the same press is a new change.
  await api.write('POST', '/api/x', { add: 1 });
  expect(seen.map(id)).toEqual(['id-1', 'id-1', 'id-1', 'id-2']);
  expect(silent).toHaveBeenCalledTimes(3);
});

test('번호를 정해서 보내면 그 번호를 쓴다', async () => {
  const { api, seen } = server(reply(200, {}), reply(200, {}));
  await api.write('POST', '/api/products', { name: '새우칩' }, 'mine');
  await api.write('POST', '/api/products', { name: '새우칩' }, 'mine');
  expect(seen.map(id)).toEqual(['mine', 'mine']);
});

test('서버가 거절하면 다시 보내지 않고 그 말을 그대로 전한다', async () => {
  const { api, seen } = server(reply(409, { code: 'changed_since', message: '그 뒤에 재고가 또 바뀌었어요.' }));
  const error: unknown = await api.write('POST', '/api/x').catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ code: 'changed_since', status: 409, message: '그 뒤에 재고가 또 바뀌었어요.' });
  expect(seen).toHaveLength(1);
});

test('401 login이면 onSignedOut을 부르고, 틀린 비밀번호의 401이면 안 부른다', async () => {
  const { api, signedOut } = server(reply(401, { code: 'wrong', message: '달라요' }), reply(401, { code: 'login', message: '다시 로그인해 주세요.' }));
  await expect(api.write('POST', '/api/login', {})).rejects.toMatchObject({ code: 'wrong' });
  expect(signedOut).not.toHaveBeenCalled();
  await expect(api.get('/api/settings')).rejects.toMatchObject({ code: 'login' });
  expect(signedOut).toHaveBeenCalledTimes(1);
});

test('읽기는 요청 번호 없이 한 번만 보낸다', async () => {
  const { api, seen } = server('x');
  await expect(api.get('/api/products')).rejects.toMatchObject({ code: 'offline' });
  expect(seen).toHaveLength(1);
  expect(id(seen[0]!)).toBeUndefined();
});

test('받은 목록에 번호가 있으면 다음에 같이 보내고, 바뀐 게 없으면 전에 받은 것을 돌려준다', async () => {
  const { api, seen } = server(reply(200, [{ stock: 3 }], 'a1'), reply(304, {}, 'a1'), reply(200, [{ stock: 4 }], 'a2'), reply(200, {}), reply(200, [], 'b1'));
  const first = await api.get('/api/products');
  expect(await api.get('/api/products')).toBe(first);
  expect(await api.get('/api/products')).toEqual([{ stock: 4 }]);
  await api.get('/api/categories');
  // Nothing of the shop stays behind after signing out.
  api.forget();
  await api.get('/api/products');
  expect(seen.map((s) => s.headers['if-none-match'])).toEqual([undefined, 'a1', 'a1', undefined, undefined]);
});
