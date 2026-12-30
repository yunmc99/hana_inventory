import { useRouter } from 'expo-router';
import { useAct } from '../api/hooks';
import { api } from '../api/session';
import { pickPdf, sendPdf } from './file';

/** Lets the person choose a PDF and starts to read it. The way back from there is this page. */
export function usePdf(go: (id: string) => void) {
  const start = useAct(async (uri: string) => {
    const { pdfId } = await sendPdf(uri);
    return api.write<{ id: string }>('POST', '/api/invoices', { pdfId });
  }, { quiet: true, done: ({ id }) => go(id) });
  const pick = async () => {
    start.reset();
    const uri = await pickPdf();
    if (uri) start.mutate(uri);
  };
  return { pick, busy: start.isPending, problem: start.error?.message };
}

/** Where an invoice goes that was just put in. */
export const useOpenNew = (how: 'push' | 'replace') => {
  const router = useRouter();
  return (id: string) => router[how]({ pathname: '/receive/[id]', params: { id, from: 'new' } });
};
