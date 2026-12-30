export const OFFLINE = '인터넷이 끊겼어요. 연결되면 다시 바꿀 수 있어요.';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

type Options = {
  baseUrl: string;
  getToken: () => string | null;
  onSignedOut: () => void;
  /** A change got no answer, so what is on the screen may not be true any more. */
  onSilent: () => void;
  newId: () => string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  wait?: (ms: number) => Promise<void>;
};

const TRIES = 3;
/** How long an answer may take. A photo has to get there first. */
const READ = 10_000;
const WRITE = 12_000;
const UPLOAD = 45_000;
/** This many long lists stay here, to be shown again when the server says that nothing changed. */
const KEPT = 8;

export type Api = ReturnType<typeof createApi>;

export function createApi({ baseUrl, getToken, onSignedOut, onSilent, newId, fetch = globalThis.fetch.bind(globalThis), wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: Options) {
  const kept = new Map<string, { tag: string; data: unknown }>();
  function keep(url: string, tag: string, data: unknown) {
    kept.delete(url);
    kept.set(url, { tag, data });
    if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  }

  async function call<T>(method: string, url: string, limit: number, headers: Record<string, string>, body?: BodyInit): Promise<T> {
    const token = getToken();
    const had = method === 'GET' ? kept.get(url) : undefined;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), limit);
    let res: Response;
    try {
      res = await fetch(baseUrl + url, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(had && { 'if-none-match': had.tag }), ...headers }, body, signal: stop.signal });
      if (res.status >= 502) throw new Error('The server did not answer');
      if (had && res.status === 304) return had.data as T;
      const data = await res.json().catch(() => ({}));
      const tag = method === 'GET' && res.ok && res.headers.get('etag');
      if (tag) keep(url, tag, data);
      if (res.ok) return data as T;
      if (res.status === 401 && data.code === 'login') onSignedOut();
      throw new ApiError(data.code ?? 'error', data.message ?? '잘 안 됐어요. 잠시 뒤에 다시 해 주세요.', res.status, data);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('offline', OFFLINE);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Tries a few times under one id, so the server does the work once even when only its answer got lost. */
  async function send<T>(method: string, url: string, limit: number, headers: Record<string, string>, body: BodyInit | undefined, id: string): Promise<T> {
    for (let n = 1; ; n++) {
      try {
        return await call<T>(method, url, limit, { ...headers, 'x-request-id': id }, body);
      } catch (error) {
        if ((error as ApiError).code !== 'offline') throw error;
        onSilent();
        if (n === TRIES) throw error;
        await wait(n * 700);
      }
    }
  }

  return {
    /** Drops every list that stayed here. */
    forget: () => kept.clear(),
    get: <T>(url: string) => call<T>('GET', url, READ, {}),
    /** Where a photo is, and what has to be sent along to be allowed to see it. */
    file: (id: string) => ({ uri: `${baseUrl}/api/files/${id}`, headers: { authorization: `Bearer ${getToken()}` } }),
    /** Give an `id` only when the same thing must not happen twice, however much later it is sent again. */
    write: <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown, id = newId()) => {
      const text = body === undefined ? undefined : JSON.stringify(body);
      return send<T>(method, url, WRITE, text === undefined ? {} : { 'content-type': 'application/json' }, text, id);
    },
    /** Sends a photo. The browser or phone writes the content type itself. */
    upload: <T>(url: string, form: FormData) => send<T>('POST', url, UPLOAD, {}, form, newId()),
  };
}
