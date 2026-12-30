import type { InvoiceView, LineView } from '@hana/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useAct } from '../api/hooks';
import { api } from '../api/session';
import { useToast } from '../ui/Toast';
import type { Act, Open } from './questions';
import { type Answers, withAnswers } from './rows';

/** Sends what a person says about an invoice, and opens what an answer needs. `readAt` is when `v` was read from the server. */
export function useAnswers(v: InvoiceView, readAt: number) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<Open | null>(null);
  const [said, setSaid] = useState<Answers>({});
  const url = `/api/invoices/${v.id}`;

  const send = useAct((act: Exclude<Act, Open>) => {
    if ('line' in act) return api.write('POST', `${url}/lines/${act.line}`, act.say);
    if ('without' in act) return api.write('DELETE', `${url}/pages/${act.without}`);
    if ('problem' in act) return api.write('POST', `${url}/problem`, act.problem);
    return api.write('POST', `${url}/missing`, { orderLineIds: [act.missing], wait: act.wait });
  });

  // Whoever stands in front of the goods goes from one to the next, faster than the answers come.
  const came = useAct(({ line, got }: { line: LineView; got: number | null }) => api.write('POST', `${url}/lines/${line.id}`, got === null ? { ok: true } : { got }), {
    quick: true,
    done: (_out, { line }) => setSaid((all) => (all[line.id] ? { ...all, [line.id]: { ...all[line.id]!, until: Date.now() } } : all)),
    failed: (error, { line }) => {
      setSaid(({ [line.id]: _lost, ...rest }) => rest);
      toast.show(error.message);
    },
  });
  /** `null`: exactly what is printed. */
  const say = (line: LineView, got: number | null) => {
    setSaid((all) => ({ ...all, [line.id]: { got: got ?? (line.unit === 'lb' ? (line.lbCount ?? 0) : line.qty!), until: Infinity } }));
    came.mutate({ line, got });
  };

  const act = (what: Act) => {
    if (!('open' in what)) return send.mutate(what);
    setOpen(null);
    if (what.open === 'page') return router.push({ pathname: '/receive/camera', params: { invoice: v.id, page: String(what.n), ...(what.no && { no: String(what.no) }) } });
    if (what.open === 'other') return router.push({ pathname: '/receive/[id]', params: { id: what.id } });
    if (what.open === 'newCompany') return router.push({ pathname: '/suppliers/edit', params: { invoice: v.id, name: v.supplierName ?? '' } });
    if (what.open === 'create') return router.push({ pathname: '/receive/[id]/new', params: { id: v.id, line: what.line.id } });
    setOpen(what);
  };

  return { lines: withAnswers(v.lines, said, readAt), act, say, send, open, close: () => setOpen(null), busy: send.isPending ? send.variables : null };
}
export type Answering = ReturnType<typeof useAnswers>;
