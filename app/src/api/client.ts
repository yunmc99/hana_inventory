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
  newId: () => string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  wait?: (ms: number) => Promise<void>;
};

const TRIES = 3;
const TIMEOUT = 15_000;

export type Api = ReturnType<typeof createApi>;

export function createApi({ baseUrl, getToken, onSignedOut, newId, fetch = globalThis.fetch.bind(globalThis), wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: Options) {
  /** Requests that never got an answer, by what they were. Pressing the same button again re-sends the same id, so the server does the work once. */
  const unanswered = new Map<string, string>();

  async function call<T>(method: string, url: string, headers: Record<string, string>, body?: BodyInit): Promise<T> {
    const token = getToken();
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT);
    let res: Response;
    try {
      res = await fetch(baseUrl + url, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers }, body, signal: stop.signal });
      if (res.status >= 502) throw new Error('The server did not answer');
      const data = await res.json().catch(() => ({}));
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

  async function send<T>(method: string, url: string, headers: Record<string, string>, body: BodyInit | undefined, key: string): Promise<T> {
    const id = unanswered.get(key) ?? newId();
    for (let n = 1; ; n++) {
      try {
        const answer = await call<T>(method, url, { ...headers, 'x-request-id': id }, body);
        unanswered.delete(key);
        return answer;
      } catch (error) {
        if ((error as ApiError).code !== 'offline') unanswered.delete(key);
        else if (n < TRIES) {
          await wait(n * 700);
          continue;
        } else unanswered.set(key, id);
        throw error;
      }
    }
  }

  return {
    get: <T>(url: string) => call<T>('GET', url, {}),
    /** Where a photo is, and what has to be sent along to be allowed to see it. */
    file: (id: string) => ({ uri: `${baseUrl}/api/files/${id}`, headers: { authorization: `Bearer ${getToken()}` } }),
    write: <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) => {
      const text = body === undefined ? undefined : JSON.stringify(body);
      return send<T>(method, url, text === undefined ? {} : { 'content-type': 'application/json' }, text, `${method} ${url} ${text ?? ''}`);
    },
    /** Sends a photo. The browser or phone writes the content type itself. */
    upload: <T>(url: string, form: FormData) => send<T>('POST', url, {}, form, `upload ${url} ${newId()}`),
  };
}
