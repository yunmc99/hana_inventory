import { createServer, type Server, type Socket } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { MaybeSent, SmtpMailer } from '../src/mail';

type Step = 'greeting' | 'MAIL' | 'DATA' | '.';
let servers: { close: () => void }[] = [];
afterEach(() => {
  for (const s of servers) s.close();
  servers = [];
});

/** A mail server that works until `silentAt` and then says nothing any more, or says no at `refuseAt`. */
async function smtp({ silentAt, refuseAt }: { silentAt?: Step; refuseAt?: Step } = {}) {
  const open = new Set<Socket>();
  const got: string[] = [];
  const server: Server = createServer((socket) => {
    open.add(socket);
    let body: string | null = null;
    const answer = (step: Step, text: string) => {
      if (step === silentAt) return;
      socket.write(`${step === refuseAt ? '554 no' : text}\r\n`);
    };
    answer('greeting', '220 hi');
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      for (const line of chunk.toString().split('\r\n').slice(0, -1)) {
        if (body !== null) {
          if (line !== '.') body += `${line}\n`;
          else {
            got.push(body);
            body = null;
            answer('.', '250 taken');
          }
        } else if (line.startsWith('DATA')) {
          if (silentAt !== 'DATA' && refuseAt !== 'DATA') body = '';
          answer('DATA', '354 go');
        } else if (line.startsWith('MAIL')) answer('MAIL', '250 ok');
        else socket.write('250 ok\r\n');
      }
    });
  }).listen(0, '127.0.0.1');
  servers.push({ close: () => (open.forEach((s) => s.destroy()), server.close()) });
  await new Promise((done) => server.once('listening', done));
  return { url: `smtp://127.0.0.1:${(server.address() as { port: number }).port}`, got };
}

const MAIL = { id: 'order-1', to: 'a@gana.example', replyTo: 'shop@store.example', fromName: '하나마트', subject: '발주서\r\nBcc: x@evil.example', text: '새우깡 2박스' };
const send = (url: string) => new SmtpMailer(url, 'mail@store.example', 400).send(MAIL).then(
  () => 'sent',
  (error: Error) => (error instanceof MaybeSent ? 'unsure' : 'failed'),
);

test('보낸 메일에 답장 주소와 발주서 번호가 있고, 제목으로 머리글을 더할 수 없다', async () => {
  const { url, got } = await smtp();
  expect(await send(url)).toBe('sent');
  const [head] = got[0]!.split('\n\n');
  expect(head).toContain('Reply-To: shop@store.example');
  expect(head).toContain('Message-ID: <order-1@store.example>');
  expect(head).not.toMatch(/^bcc:/im);
});

test('본문을 다 받고 답이 없으면 갔는지 모르는 것이다', async () => {
  const { url, got } = await smtp({ silentAt: '.' });
  expect(await send(url)).toBe('unsure');
  expect(got).toHaveLength(1);
});

test('그 전에 답이 끊기거나 거절하면 안 간 것이고, 오래 기다리지 않는다', async () => {
  const started = Date.now();
  const all = await Promise.all([
    ...(['greeting', 'MAIL', 'DATA'] as const).map((silentAt) => smtp({ silentAt })),
    ...(['greeting', 'MAIL', 'DATA', '.'] as const).map((refuseAt) => smtp({ refuseAt })),
  ].map(async (server) => send((await server).url)));
  expect(all).toEqual(all.map(() => 'failed'));
  expect(await send('smtp://127.0.0.1:1')).toBe('failed');
  expect(Date.now() - started).toBeLessThan(2000);
});
