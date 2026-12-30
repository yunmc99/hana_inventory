import { type Category, countText, type ProductDetail, type ProductRow, type ScanResult, type StockResult } from '@hana/core';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { CountChange } from '../stock/useCount';
import { useToast } from '../ui/Toast';
import { api, queries } from './session';

export type Sort = 'low' | 'high' | 'name';

const query = (params: Record<string, string | undefined>) => new URLSearchParams(Object.entries(params).filter((p): p is [string, string] => !!p[1])).toString();

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/api/categories') });

export function useProducts(params: { category?: string; sub?: string; sort?: Sort; status?: 'stopped' }) {
  const q = query(params);
  return useQuery({ queryKey: ['products', params.category ?? '', q], queryFn: () => api.get<ProductRow[]>(`/api/products?${q}`), placeholderData: (old, last) => (last?.queryKey[1] === (params.category ?? '') ? old : undefined) });
}

export const useSearch = (q: string) => useQuery({ queryKey: ['search', q], queryFn: () => api.get<ProductRow[]>(`/api/search?${query({ q })}`), enabled: !!q, placeholderData: keepPreviousData });

export const useProduct = (id: string) => useQuery({ queryKey: ['product', id], queryFn: () => api.get<ProductDetail>(`/api/products/${id}`) });

export const useSimilar = (name: string, size: string) =>
  useQuery({ queryKey: ['similar', name, size], queryFn: () => api.get<ProductRow[]>(`/api/similar?${query({ name, size })}`), enabled: name.length > 1, placeholderData: keepPreviousData });

const scanned = (code: string) => ({ queryKey: ['scan', code], queryFn: () => api.get<ScanResult>(`/api/scan/${encodeURIComponent(code)}`) });

/** Asks the server what a barcode is, always anew. */
export async function lookUp(code: string): Promise<ScanResult> {
  const found = await queries.fetchQuery({ ...scanned(code), staleTime: 0 });
  if (found.product) queries.setQueryData(['product', found.product.id], found.product);
  return found;
}
export const useScanned = (code: string | null) => useQuery({ ...scanned(code ?? ''), enabled: !!code });

/** Something a person does. Every list is read again afterwards, and a refusal is said out loud unless the screen shows it itself. */
export function useAct<In, Out>(act: (input: In) => Promise<Out>, { done, quiet }: { done?: (out: Out, input: In) => void; quiet?: boolean } = {}) {
  const toast = useToast();
  return useMutation({
    mutationFn: act,
    onSuccess: (out, input) => {
      done?.(out, input);
      return queries.invalidateQueries();
    },
    onError: (error) => {
      if (!quiet) toast.show(error.message);
    },
  });
}

const left = (n: number | null) => (n === null ? '재고 미확인으로' : `${countText(n)}개로`);

/** Saves a count and offers to take it back. */
export function useSaveStock(done?: () => void) {
  const toast = useToast();
  const undo = useAct(({ movementId }: { name: string; movementId: number }) => api.write<StockResult>('POST', '/api/stock/undo', { movementId }), {
    done: ({ after }, { name }) => toast.show(`${name} ${left(after)} 되돌림`),
  });
  return useAct(({ product, change }: { product: ProductRow; change: CountChange }) => api.write<StockResult>('POST', `/api/products/${product.id}/stock`, change), {
    done: ({ after, movementId }, { product: { name } }) => {
      if (movementId === null) toast.show(`${name} ${countText(after ?? 0)}개 그대로 저장함`);
      else toast.show(`${name} ${left(after)} 고침`, () => undo.mutate({ name, movementId }));
      done?.();
    },
  });
}
