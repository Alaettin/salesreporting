import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Direction, Unit } from '@domain/dates.ts';
import { resolveDateRange } from '@domain/dates.ts';
import { applyFilters, type ExtraFilters } from '@domain/pipeline.ts';
import type { FilterDefaults, OpportunityView } from '@domain/types.ts';
import { usePipeline } from './api.ts';

interface FilterState {
  direction: Direction;
  unit: Unit;
  count: number;
  threshold: number;
  extra: ExtraFilters;
}

interface Ctx extends FilterState {
  set: (patch: Partial<FilterState>) => void;
  setExtra: (patch: Partial<ExtraFilters>) => void;
}

const FilterCtx = createContext<Ctx | null>(null);

/** Startet mit den gespeicherten Standards; Änderungen gelten bis zum Neuladen. */
export function FilterProvider({ defaults, children }: { defaults: FilterDefaults; children: ReactNode }) {
  const [state, setState] = useState<FilterState>({
    ...defaults,
    extra: { responsible: [], status: [], strategicOnly: false, scorecardOnly: false },
  });
  const value = useMemo<Ctx>(
    () => ({
      ...state,
      set: (patch) => setState((s) => ({ ...s, ...patch })),
      setExtra: (patch) => setState((s) => ({ ...s, extra: { ...s.extra, ...patch } })),
    }),
    [state],
  );
  return <FilterCtx.Provider value={value}>{children}</FilterCtx.Provider>;
}

export function useFilters(): Ctx {
  const c = useContext(FilterCtx);
  if (!c) throw new Error('FilterProvider fehlt');
  return c;
}

export interface PipelineView {
  today: string;
  quarter: [string, string];
  all: OpportunityView[];
  /** Zugeordnete Opportunities nach Zusatzfiltern (wie matched_opps im Dummy). */
  matched: OpportunityView[];
  focus: OpportunityView[];
  rest: OpportunityView[];
  range: [string, string];
  threshold: number;
}

export function usePipelineView(): { data?: PipelineView; isLoading: boolean; error: Error | null } {
  const q = usePipeline();
  const f = useFilters();
  const data = useMemo(() => {
    if (!q.data) return undefined;
    const all = q.data.opportunities;
    const matched = applyFilters(
      all.filter((o) => o.optyId !== null),
      f.extra,
    );
    const focus = matched.filter((o) => o.isFocusQuarter || o.strategicallyImportant).sort((a, b) => (a.closeDate ?? '').localeCompare(b.closeDate ?? ''));
    const focusKeys = new Set(focus.map((o) => o.key));
    return {
      today: q.data.today,
      quarter: q.data.quarter,
      all,
      matched,
      focus,
      rest: matched.filter((o) => !focusKeys.has(o.key)),
      range: resolveDateRange(f.direction, f.unit, f.count, q.data.today),
      threshold: f.threshold,
    };
  }, [q.data, f.extra, f.direction, f.unit, f.count, f.threshold]);
  return { data, isLoading: q.isLoading, error: q.error };
}
