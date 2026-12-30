import type { InvoiceView } from '@hana/core';
import type { ReactNode } from 'react';
import { Sheet } from '../ui/Sheet';
import { BindSheet } from './BindSheet';
import { CompanySheet } from './CompanySheet';
import { FixSheet } from './FixSheet';
import { GotSheet } from './GotSheet';
import { TypeSheet } from './TypeSheet';
import type { Answering } from './useAnswers';

/** Whatever an answer needs, in one panel. A phone cannot open a second one while the first is closing. */
export function Panel({ invoice, answering: { open, act, say, close } }: { invoice: InvoiceView; answering: Answering }) {
  if (!open) return null;
  let label = '';
  let body: ReactNode;
  if (open.open === 'came') {
    const { line } = open;
    const more = invoice.state === 'checking' && { onWrong: () => act({ open: 'fix', line }), onOther: () => act({ open: 'bind', line }) };
    // In the list the answer shows at once. A question stays until the server has its answer.
    const save = (got: number) => (close(), line.state === 'ask' || invoice.state === 'done' ? act({ line: line.id, say: { got } }) : say(line, got));
    [label, body] = ['온 개수 고르기', <GotSheet line={line} onSave={save} onClose={close} {...more} />];
  } else if (open.open === 'fix') [label, body] = ['invoice 숫자 고치기', <FixSheet invoice={invoice} line={open.line} onDone={close} onClose={close} />];
  else if (open.open === 'add') [label, body] = ['빠진 상품 넣기', <FixSheet invoice={invoice} start={open.start} onDone={close} onClose={close} />];
  else if (open.open === 'bind') [label, body] = ['어느 상품이에요?', <BindSheet invoice={invoice} line={open.line} onNew={() => act({ open: 'create', line: open.line })} onDone={close} onClose={close} />];
  else if (open.open === 'company') [label, body] = ['거래처 고르기', <CompanySheet invoice={invoice} onNew={() => act({ open: 'newCompany' })} onClose={close} />];
  else if (open.open === 'perBox') [label, body] = ['1박스 개수 넣기', <TypeSheet invoice={invoice} what={{ open: 'perBox', line: open.line }} onClose={close} />];
  else if (open.open === 'date' || open.open === 'number' || open.open === 'total') [label, body] = ['invoice 고치기', <TypeSheet invoice={invoice} what={{ open: open.open }} onClose={close} />];
  else return null;
  return <Sheet label={label} onClose={close} pad={false}>{body}</Sheet>;
}
