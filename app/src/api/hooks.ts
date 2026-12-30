import { type CartData, type Category, countText, type DashboardData, type InvoiceRow, type InvoiceView, type MergeGroup, type OrderPreview, type ProductDetail, type ProductRow, type ScanResult, type SetupCount, type StockResult, type StoreSettings, type SupplierDetail, type SupplierRow } from '@hana/core';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { CountChange } from '../stock/useCount';
import { useToast } from '../ui/Toast';
import { ApiError } from './client';
import { api, queries } from './session';

export type Sort = 'low' | 'high' | 'name';

const query = (params: Record<string, string | undefined>) => new URLSearchParams(Object.entries(params).filter((p): p is [string, string] => !!p[1])).toString();

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/api/categories') });

type ProductList = { category?: string; sub?: string; sort?: Sort; status?: 'stopped' };
export const productsKey = (params: ProductList) => ['products', params.category ?? '', query(params)];

export function useProducts(params: ProductList) {
  return useQuery({ queryKey: productsKey(params), queryFn: () => api.get<ProductRow[]>(`/api/products?${query(params)}`), placeholderData: (old, last) => (last?.queryKey[1] === (params.category ?? '') ? old : undefined) });
}

export const useSearch = (q: string) => useQuery({ queryKey: ['search', q], queryFn: () => api.get<ProductRow[]>(`/api/search?${query({ q })}`), enabled: !!q, placeholderData: keepPreviousData });

export const useProduct = (id: string) => useQuery({ queryKey: ['product', id], queryFn: () => api.get<ProductDetail>(`/api/products/${id}`) });

export const useSimilar = (name: string, size: string) =>
  useQuery({ queryKey: ['similar', name, size], queryFn: () => api.get<ProductRow[]>(`/api/similar?${query({ name, size })}`), enabled: name.length > 1, placeholderData: keepPreviousData });

export const useSetup = () => useQuery({ queryKey: ['setup'], queryFn: () => api.get<SetupCount>('/api/setup/count') });

export const useGroups = () => useQuery({ queryKey: ['groups'], queryFn: () => api.get<MergeGroup[]>('/api/setup/groups') });

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api.get<StoreSettings>('/api/settings') });

export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<DashboardData>('/api/dashboard') });

export const useCart = () =>
  useQuery({
    queryKey: ['cart'],
    queryFn: () => api.get<CartData>('/api/cart'),
    // Whether an email got through is known within seconds.
    refetchInterval: (q) => (q.state.data?.orders.some((o) => o.state === 'sending') ? 2000 : 15_000),
  });

export const usePreview = (supplierId: string) => useQuery({ queryKey: ['preview', supplierId], queryFn: () => api.get<OrderPreview>(`/api/orders/preview/${supplierId}`) });

export const useSupplier = (id: string | undefined) => useQuery({ queryKey: ['supplier', id], queryFn: () => api.get<SupplierDetail>(`/api/suppliers/${id}`), enabled: id !== undefined });

export const useSuppliers = () => useQuery({ queryKey: ['suppliers'], queryFn: () => api.get<SupplierRow[]>('/api/suppliers') });

/** Reading goes on at the server, so while something is read we look often. */
const READING = 1500;

export const useInvoices = () =>
  useQuery({ queryKey: ['invoices'], queryFn: () => api.get<InvoiceRow[]>('/api/invoices'), refetchInterval: (q) => (q.state.data?.some((v) => v.state === 'reading') ? READING : 15_000) });

export const useInvoice = (id: string) =>
  useQuery({ queryKey: ['invoice', id], queryFn: () => api.get<InvoiceView>(`/api/invoices/${id}`), refetchInterval: (q) => (q.state.data?.state === 'reading' ? READING : 15_000) });

const scanned = (code: string) => ({ queryKey: ['scan', code], queryFn: () => api.get<ScanResult>(`/api/scan/${encodeURIComponent(code)}`) });

/** Asks the server what a barcode is, always anew. */
export async function lookUp(code: string): Promise<ScanResult> {
  const found = await queries.fetchQuery({ ...scanned(code), staleTime: 0 });
  if (found.product) queries.setQueryData(['product', found.product.id], found.product);
  return found;
}
export const useScanned = (code: string | null) => useQuery({ ...scanned(code ?? ''), enabled: !!code });

type Options<In, Out> = {
  done?: (out: Out, input: In) => void;
  /** Says a refusal in its own words. */
  failed?: (error: Error, input: In) => void;
  /** The screen shows a refusal itself. */
  quiet?: boolean;
  /** The screen already shows the result, so nobody waits until the lists are read again. */
  quick?: boolean;
};

/** Only the answer may be missing: what the person asked for can be done all the same. */
const UNSURE = '됐는지 확인 못 했어요. 다시 연결되면 봐 주세요.';
export const unsure = (error: Error) => (error instanceof ApiError && error.code === 'offline' ? new ApiError('offline', UNSURE) : error);

/** Something a person does. Every list is read again afterwards, and a refusal is said out loud. */
export function useAct<In, Out>(act: (input: In) => Promise<Out>, { done, failed, quiet, quick }: Options<In, Out> = {}) {
  const toast = useToast();
  return useMutation({
    mutationFn: (input: In) =>
      act(input).catch((error: Error) => {
        throw unsure(error);
      }),
    onSuccess: (out, input) => {
      done?.(out, input);
      const read = queries.invalidateQueries();
      return quick ? undefined : read;
    },
    onError: (error, input) => {
      // Refused, often because another phone was faster. So what is on the screen is old.
      if ((error as ApiError).status) void queries.invalidateQueries();
      if (failed) failed(error, input);
      else if (!quiet) toast.show(error.message);
    },
  });
}

/** Takes back what was done to many products or to a category. The server knows how it was. */
export function useUndo(): (id: string) => void {
  const toast = useToast();
  const { mutate } = useAct((id: string) => api.write('POST', `/api/undo/${id}`), { done: () => toast.show('되돌림') });
  return mutate;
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
      // Another phone made the count unknown meanwhile, so there was nothing to add to.
      if (after === null) return toast.show(`${name} 재고 미확인이에요. 세어서 넣어 주세요`);
      if (movementId === null) toast.show(`${name} ${countText(after)}개 그대로 저장함`);
      else toast.show(`${name} ${left(after)} 고침`, () => undo.mutate({ name, movementId }));
      done?.();
    },
  });
}
