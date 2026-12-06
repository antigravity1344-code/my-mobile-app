import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type {
  OrderItem,
  OrderFilterTab,
  OrderSortOption,
  OrderStats,
} from '../types/order';
import { orderService, type CancelQuote } from '../services/orderService';
import { applyOrdersFetch, shouldStartOrdersRefresh } from '../services/ordersFetch';
import { createLatestRequestGuard } from '../services/orderStatusWatch';
import { selectCustomerOrders } from '../services/orderPayload';
import { appStorage } from '../../../utils/storage';
import { previewActive } from '../../../components/native/previewRuntime';

const CUSTOMER_USER_STORAGE_KEY = 'PAKSHO_USER_CUSTOMER';

async function resolveCustomerUserId(): Promise<string> {
  if (previewActive()) return 'PREVIEW-CUSTOMER';
  const savedUserStr = await appStorage.getItem<string>(CUSTOMER_USER_STORAGE_KEY, '');
  if (!savedUserStr) {
    return '';
  }
  try {
    const parsed = JSON.parse(savedUserStr) as { id?: unknown };
    return typeof parsed?.id === 'string' ? parsed.id.trim() : '';
  } catch {
    return '';
  }
}


interface OrdersContextValue {
  orders: OrderItem[];
  allOrders: OrderItem[];
  loading: boolean;
  loadError: string | null;
  refreshing: boolean;
  filterTab: OrderFilterTab;
  searchQuery: string;
  sortOption: OrderSortOption;
  stats: OrderStats;
  selectedOrderId: string | null;
  selectedOrder: OrderItem | undefined;
  ratingModalOrderId: string | null;
  setFilterTab: (tab: OrderFilterTab) => void;
  setSearchQuery: (query: string) => void;
  setSortOption: (sort: OrderSortOption) => void;
  refreshOrders: (options?: { silent?: boolean }) => Promise<void>;
  selectOrder: (orderId: string | null) => void;
  openRatingModal: (orderId: string) => void;
  closeRatingModal: () => void;
  cancelOrder: (
    orderId: string,
    reason?: string,
    confirmQuote?: CancelQuote,
  ) => Promise<{
    success: boolean;
    error?: string;
    needsConfirmation?: boolean;
    message?: string;
    quote?: CancelQuote;
  }>;
  respondToCompletion: (orderId: string, answer: 'yes' | 'no', requestId: string) =>
    Promise<{ success: boolean; error?: string }>;
  respondToStart: (orderId: string, answer: 'yes' | 'no', promptEventId: string) =>
    Promise<{ success: boolean; error?: string }>;
  rateOrder: (
    orderId: string,
    rating: number,
    comment?: string,
    tags?: string[],
  ) => Promise<{ success: boolean; error?: string }>;
  addNewOrder: (order: OrderItem) => Promise<{ success: boolean; error?: string; code?: string; order?: OrderItem }>;
  /** خروج یا تغییر کاربر: همه سفارش‌ها و انتخاب‌های کاربر قبلی پاک می‌شود. */
  resetOrders: () => Promise<void>;
}

const OrdersContext = createContext<OrdersContextValue | undefined>(undefined);

export const OrdersProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [allOrders, setAllOrders] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [filterTab, setFilterTab] = useState<OrderFilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOption, setSortOption] = useState<OrderSortOption>('NEWEST');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [ratingModalOrderId, setRatingModalOrderId] = useState<string | null>(null);

  const requestGuard = useRef(createLatestRequestGuard());
  const inFlightCount = useRef(0);
  const loadErrorRef = useRef<string | null>(null);
  const allOrdersRef = useRef<OrderItem[]>([]);

  const fetchOrders = useCallback(async (options?: { silent?: boolean }) => {
    const isCurrent = requestGuard.current();
    inFlightCount.current += 1;
    try {
      const userId = await resolveCustomerUserId();
      const loaded = await orderService.getOrders('ALL', '', 'NEWEST', userId);
      const next = applyOrdersFetch(
        { loadError: loadErrorRef.current, orders: allOrdersRef.current },
        {
          isCurrent: isCurrent(),
          silent: Boolean(options?.silent),
          error: loaded.error,
          orders: loaded.orders,
        },
      );
      if (!isCurrent()) return;
      const ordersChanged = next.orders !== allOrdersRef.current;
      const errorChanged = next.loadError !== loadErrorRef.current;
      loadErrorRef.current = next.loadError;
      allOrdersRef.current = next.orders;
      if (errorChanged) setLoadError(next.loadError);
      if (ordersChanged) setAllOrders(next.orders);
    } finally {
      inFlightCount.current = Math.max(0, inFlightCount.current - 1);
      if (isCurrent()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  // جستجو، تب و مرتب‌سازی فقط روی فهرست بارگذاری‌شده اعمال می‌شود؛ با هر حرف تایپ‌شده درخواست سرور نمی‌رود.
  const orders = useMemo(
    () => selectCustomerOrders(allOrders, filterTab, searchQuery, sortOption),
    [allOrders, filterTab, searchQuery, sortOption],
  );

  const refreshOrders = useCallback(async (options?: { silent?: boolean }) => {
    if (!shouldStartOrdersRefresh(Boolean(options?.silent), inFlightCount.current > 0)) return;
    if (!options?.silent) setRefreshing(true);
    await fetchOrders(options);
  }, [fetchOrders]);

  const stats = useMemo(() => orderService.calculateStats(allOrders), [allOrders]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? allOrders.find((item) => item.id === selectedOrderId) : undefined),
    [selectedOrderId, allOrders],
  );

  const selectOrder = useCallback((orderId: string | null) => {
    setSelectedOrderId(orderId);
  }, []);

  const openRatingModal = useCallback((orderId: string) => {
    setRatingModalOrderId(orderId);
  }, []);

  const closeRatingModal = useCallback(() => {
    setRatingModalOrderId(null);
  }, []);

  const cancelOrder = useCallback(
    async (orderId: string, reason?: string, confirmQuote?: CancelQuote) => {
      const userId = await resolveCustomerUserId();
      const result = await orderService.cancelOrder(orderId, reason, userId, confirmQuote);
      if (result.success && result.order) {
        setAllOrders((prev) => {
          const next = prev.map((item) =>
            item.id === orderId ? { ...item, ...result.order!, status: result.order!.status } : item,
          );
          allOrdersRef.current = next;
          return next;
        });
        await fetchOrders();
      }
      return result;
    },
    [fetchOrders],
  );

  const respondToStart = useCallback(async (orderId: string, answer: 'yes' | 'no', promptEventId: string) => {
    const result = await orderService.respondToStart(orderId, answer, promptEventId);
    // A conflict can carry a newer question. Show that order, but never resend the old answer.
    if (result.order) {
      setAllOrders((prev) => {
        const next = prev.map((item) => item.id === orderId ? result.order! : item);
        allOrdersRef.current = next;
        return next;
      });
    }
    if (result.success || result.needsRefresh) await fetchOrders();
    return { success: result.success, error: result.error };
  }, [fetchOrders]);

  const respondToCompletion = useCallback(async (orderId: string, answer: 'yes' | 'no', requestId: string) => {
    const result = await orderService.respondToCompletion(orderId, answer, requestId);
    // A conflict can carry a newer question. Show that order, but never resend the old answer.
    if (result.order) {
      setAllOrders((prev) => {
        const next = prev.map((item) => item.id === orderId ? result.order! : item);
        allOrdersRef.current = next;
        return next;
      });
    }
    if (result.success || result.needsRefresh) await fetchOrders();
    return { success: result.success, error: result.error };
  }, [fetchOrders]);

  const rateOrder = useCallback(
    async (orderId: string, rating: number, comment?: string, tags?: string[]) => {
      const result = await orderService.rateOrder(orderId, rating, comment, tags);
      if (result.success) {
        const ratedOrder = result.order;
        if (ratedOrder) {
          setAllOrders((prev) => {
            const next = prev.map((item) => item.id === orderId ? ratedOrder : item);
            allOrdersRef.current = next;
            return next;
          });
        }
        closeRatingModal();
        void fetchOrders();
      }
      return result;
    },
    [fetchOrders, closeRatingModal],
  );

  const resetOrders = useCallback(async () => {
    // پاسخ درخواست‌های در جریانِ کاربر قبلی دیگر اعمال نمی‌شود.
    requestGuard.current();
    // درخواست کهنه دیگر loading را خاموش نمی‌کند؛ شمارنده صفر می‌شود تا رفرش بی‌صدای کاربر بعدی رد نشود.
    inFlightCount.current = 0;
    allOrdersRef.current = [];
    loadErrorRef.current = null;
    setAllOrders([]);
    setLoadError(null);
    setLoading(true);
    setRefreshing(false);
    setFilterTab('ALL');
    setSearchQuery('');
    setSortOption('NEWEST');
    setSelectedOrderId(null);
    setRatingModalOrderId(null);
    await orderService.clearOrdersCache();
  }, []);

  const addNewOrder = useCallback(
    async (order: OrderItem) => {
      const userId = await resolveCustomerUserId();
      if (!userId) {
        return {
          success: false,
          error: 'برای ثبت سفارش، لطفاً دوباره وارد حساب خود شوید.',
        };
      }

      const res = await orderService.addOrder(order, userId);
      if (res.success) {
        void fetchOrders();
      }
      return res;
    },
    [fetchOrders],
  );

  return (
    <OrdersContext.Provider
      value={{
        orders,
        allOrders,
        loading,
        loadError,
        refreshing,
        filterTab,
        searchQuery,
        sortOption,
        stats,
        selectedOrderId,
        selectedOrder,
        ratingModalOrderId,
        setFilterTab,
        setSearchQuery,
        setSortOption,
        refreshOrders,
        selectOrder,
        openRatingModal,
        closeRatingModal,
        cancelOrder,
        rateOrder,
        respondToStart,
        respondToCompletion,
        addNewOrder,
        resetOrders,
      }}
    >
      {children}
    </OrdersContext.Provider>
  );
};

export const useOrders = (): OrdersContextValue => {
  const context = useContext(OrdersContext);
  if (!context) {
    throw new Error('useOrders must be used within an OrdersProvider');
  }
  return context;
};
