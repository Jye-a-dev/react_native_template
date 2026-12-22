import { useQuery } from '@tanstack/react-query';
import { env } from '@/config/env';
import { exampleListSchema } from '@/features/example/schemas/example.schema';
import type {
  ExampleFilter,
  ExampleItem,
  ExampleListResult,
} from '@/features/example/types/example.types';

const FALLBACK_ITEMS: ExampleItem[] = [
  {
    id: '1',
    title: 'New Architecture + Hermes V1',
    description:
      'Fabric renderer, TurboModules, and Hermes V1 enabled by default.',
    status: 'active',
  },
  {
    id: '2',
    title: 'Zod Validated Env',
    description: `Connected to ${env.API_BASE_URL} (Metro port ${env.PORT}).`,
    status: 'active',
  },
  {
    id: '3',
    title: 'Legacy Architecture Opt-Out',
    description:
      'Deprecated legacy bridge patterns are intentionally disabled.',
    status: 'archived',
  },
];

export const exampleKeys = {
  all: ['examples'] as const,
  list: (filter: ExampleFilter) => [...exampleKeys.all, filter] as const,
};

function filterItems(
  items: ExampleItem[],
  filter: ExampleFilter,
): ExampleItem[] {
  if (filter === 'all') {
    return items;
  }
  return items.filter(item => item.status === filter);
}

export async function fetchExampleItems(
  filter: ExampleFilter,
  signal?: AbortSignal,
): Promise<ExampleListResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(`${env.API_BASE_URL}/examples`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const json: unknown = await response.json();
    const parsed = exampleListSchema.parse(json);
    return {
      items: filterItems(parsed, filter),
      source: 'api',
    };
  } catch {
    return {
      items: filterItems(FALLBACK_ITEMS, filter),
      source: 'fallback',
    };
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export function useExampleItemsQuery(filter: ExampleFilter) {
  return useQuery({
    queryKey: exampleKeys.list(filter),
    queryFn: ({ signal }) => fetchExampleItems(filter, signal),
    initialData: () => ({
      items: filterItems(FALLBACK_ITEMS, filter),
      source: 'fallback' as const,
    }),
  });
}
