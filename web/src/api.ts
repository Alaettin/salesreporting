import { QueryCache, QueryClient, useQuery } from '@tanstack/react-query';
import type { FilterDefaults, OpportunityDetail, OpportunityView } from '@domain/types.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    // Sitzung abgelaufen: zurück zum Login.
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) queryClient.setQueryData(['me'], null);
    },
  }),
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    credentials: 'same-origin',
    headers: json !== undefined ? { 'content-type': 'application/json', ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    let msg = `Fehler ${res.status}`;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch {
      /* keine JSON-Antwort */
    }
    if (res.status === 401 && !url.endsWith('/login')) queryClient.setQueryData(['me'], null);
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

export interface PipelineData {
  today: string;
  quarter: [string, string];
  opportunities: OpportunityView[];
}

export const usePipeline = () => useQuery({ queryKey: ['pipeline'], queryFn: () => api<PipelineData>('/api/opportunities') });

export const useOpportunity = (id: string | undefined) =>
  useQuery({ queryKey: ['opportunity', id], queryFn: () => api<OpportunityDetail>(`/api/opportunities/${encodeURIComponent(id!)}`), enabled: !!id });

export const useFilterDefaults = () => useQuery({ queryKey: ['filters'], queryFn: () => api<FilterDefaults>('/api/settings/filters') });

export async function setStrategic(optyId: string, value: boolean): Promise<void> {
  await api(`/api/opportunities/${encodeURIComponent(optyId)}/strategic`, { method: 'PUT', json: { value } });
  await Promise.all([queryClient.invalidateQueries({ queryKey: ['pipeline'] }), queryClient.invalidateQueries({ queryKey: ['opportunity', optyId] })]);
}
