import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { campaignApi, orderRequestsApi, ordersApi, peopleApi, summaryApi, usersApi } from './endpoints';
import type { OrderDetail, OrderFilters, OrderRequest, OrderRequestPage } from './types';

export const queryKeys = {
  campaign: ['campaign'] as const,
  orders: (filters: OrderFilters) => ['orders', filters] as const,
  order: (id: string) => ['order', id] as const,
  people: (search: string) => ['people', search] as const,
  summary: (batchId: string | null) => ['summary', batchId] as const,
  pendingRequests: ['order-requests', 'pending'] as const,
  users: ['users'] as const,
};

export function useCampaign() {
  return useQuery({ queryKey: queryKeys.campaign, queryFn: campaignApi.current, staleTime: 5 * 60_000 });
}

export function useOrders(filters: OrderFilters) {
  return useQuery({
    queryKey: queryKeys.orders(filters),
    queryFn: () => ordersApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useOrder(id: string) {
  return useQuery({ queryKey: queryKeys.order(id), queryFn: () => ordersApi.get(id) });
}

export function usePeopleSearch(search: string) {
  const term = search.trim();
  return useQuery({
    queryKey: queryKeys.people(term),
    queryFn: () => peopleApi.search(term),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useSummary(batchId: string | null) {
  return useQuery({
    queryKey: queryKeys.summary(batchId),
    queryFn: () => summaryApi.get(batchId),
    placeholderData: keepPreviousData,
  });
}

/** After any change to an order: keep the fresh detail and refetch lists and totals. */
export function useOrderChanged() {
  const queryClient = useQueryClient();
  return useCallback(
    (...orders: OrderDetail[]) => {
      for (const order of orders) queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['summary'] });
      void queryClient.invalidateQueries({ queryKey: ['people'] });
    },
    [queryClient],
  );
}

/** Public orders waiting for confirmation, 50 at a time. Polled so the badge stays current. */
export function usePendingRequests(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.pendingRequests,
    queryFn: ({ pageParam }) => orderRequestsApi.pending(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled,
    refetchInterval: 60_000,
  });
}

/** Loaded requests, in queue order. */
export function pendingItems(data: InfiniteData<OrderRequestPage> | undefined): OrderRequest[] {
  return data?.pages.flatMap((page) => page.items) ?? [];
}

/** Every pending request, loaded or not (badge and counters). */
export function pendingTotal(data: InfiniteData<OrderRequestPage> | undefined): number {
  return data?.pages[0]?.total ?? 0;
}

/** Takes a decided request out of the queue right away; the refetch that follows confirms it. */
export function removePendingRequest(queryClient: QueryClient, id: string) {
  queryClient.setQueryData<InfiniteData<OrderRequestPage>>(queryKeys.pendingRequests, (current) =>
    current && {
      ...current,
      pages: current.pages.map((page) => ({
        ...page,
        items: page.items.filter((row) => row.id !== id),
        total: Math.max(0, page.total - 1),
      })),
    },
  );
  void queryClient.invalidateQueries({ queryKey: ['order-requests'] });
  void queryClient.invalidateQueries({ queryKey: ['summary'] });
}

export function useUsers() {
  return useQuery({ queryKey: queryKeys.users, queryFn: usersApi.list });
}
