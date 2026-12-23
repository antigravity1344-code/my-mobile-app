import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View
} from 'react-native';
import {
  Search,
  X,
  RotateCw,
  SlidersHorizontal,
  Wallet,
  Clock,
  CheckCircle,
  PackageCheck,
} from 'lucide-react-native';
import { useOrders } from '../hooks/useOrders';
import type { OrderItem, OrderSortOption } from '../types/order';
import { OrderFilterTabs } from './OrderFilterTabs';
import { OrderCard } from './OrderCard';
import { EmptyOrdersState } from './EmptyOrdersState';
import { formatOrderAmount } from '../services/orderService';
import { startOrderStatusWatch } from '../services/orderStatusWatch';
import { OrderDetailModal } from './OrderDetailModal';
import { OrderRatingModal } from './OrderRatingModal';
import { formatStoredAmount } from '../services/money';
import { RTL_SINGLE_LINE_INPUT } from '../../../components/native/rtlInput';
import { type, colors } from '../../../theme';
import { AppText as Text } from '../../../theme/AppText';

interface OrdersScreenProps {
  onNavigateToBooking?: () => void;
  onGoldenRequest?: (order: OrderItem) => void;
  initialOrderId?: string | null;
}

const SORT_OPTIONS: { key: OrderSortOption; label: string }[] = [
  { key: 'NEWEST', label: 'جدیدترین' },
  { key: 'OLDEST', label: 'قدیمی‌ترین' },
  { key: 'PRICE_HIGH', label: 'بیشترین مبلغ' },
  { key: 'PRICE_LOW', label: 'کمترین مبلغ' },
];

export const OrdersScreen: React.FC<OrdersScreenProps> = ({ onNavigateToBooking, onGoldenRequest, initialOrderId }) => {
  const {
    orders,
    loading,
    loadError,
    refreshing,
    filterTab,
    searchQuery,
    sortOption,
    stats,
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
    allOrders,
  } = useOrders();

  const [showSortMenu, setShowSortMenu] = useState(false);
  const [ratingNotice, setRatingNotice] = useState(false);

  useEffect(() => {
    if (initialOrderId) {
      selectOrder(initialOrderId);
    }
  }, [initialOrderId, selectOrder]);

  useEffect(() => {
    void refreshOrders({ silent: true });
    return startOrderStatusWatch({
      refresh: () => refreshOrders({ silent: true }),
    });
  }, [refreshOrders]);

  const activeRatingOrder = ratingModalOrderId
    ? allOrders.find((item) => item.id === ratingModalOrderId)
    : undefined;

  // true only when the detail was opened from the card's «لغو» button (opens with the cancel prompt).
  const [openWithCancel, setOpenWithCancel] = useState(false);

  const handleOpenDetail = (order: OrderItem) => {
    setOpenWithCancel(false);
    selectOrder(order.id);
  };

  const handleCloseDetail = () => {
    setOpenWithCancel(false);
    selectOrder(null);
  };

  const handleResetFilters = () => {
    setFilterTab('ALL');
    setSearchQuery('');
    setSortOption('NEWEST');
  };

  return (
    <View style={styles.container}>
      {ratingNotice ? (
        <Pressable onPress={() => setRatingNotice(false)} accessibilityRole="button" accessibilityLabel="بستن پیام ثبت امتیاز" style={styles.ratingNotice}>
          <Text accessibilityLiveRegion="polite" style={styles.ratingNoticeText} typographyRole="paragraph">امتیاز ثبت شد.</Text>
        </Pressable>
      ) : null}
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View pointerEvents="none" style={styles.headerSpacer} />
          <View style={styles.headerTitleCol}>
            <Text style={styles.title} typographyRole="heading">سفارش‌های من</Text>
          </View>
          <Pressable
            onPress={() => void refreshOrders()}
            style={({ pressed }) => [styles.refreshBtn, pressed && styles.refreshBtnPressed]}
            disabled={refreshing}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={colors.teal} />
            ) : (
              <RotateCw size={17} color={colors.teal} />
            )}
          </Pressable>
        </View>
        <Text style={styles.subtitle} typographyRole="paragraph">پیگیری وضعیت زنده، مشاهده فاکتورها و ارسال بازخورد</Text>
      </View>

      <ScrollView
        style={styles.scrollArea}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Quick Stats Cards */}
        <View style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: colors.tealSoft, borderColor: '#B9DCD9' }]}>
            <View style={styles.statIconWrap}>
              <PackageCheck size={16} color={colors.teal} />
            </View>
            <Text style={styles.statNumber} typographyRole="preserve">{formatOrderAmount(stats.totalCount)}</Text>
            <Text style={[styles.statTitle, { alignSelf: 'stretch' }]} typographyRole="heading">کل سفارش‌ها</Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: '#fef3c7', borderColor: '#fde68a' }]}>
            <View style={styles.statIconWrap}>
              <Clock size={16} color="#d97706" />
            </View>
            <Text style={[styles.statNumber, { color: '#b45309' }]} typographyRole="preserve">
              {formatOrderAmount(stats.activeCount)}
            </Text>
            <Text style={[styles.statTitle, { alignSelf: 'stretch' }]} typographyRole="heading">جاری و فعال</Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }]}>
            <View style={styles.statIconWrap}>
              <CheckCircle size={16} color="#059669" />
            </View>
            <Text style={[styles.statNumber, { color: '#047857' }]} typographyRole="preserve">
              {formatOrderAmount(stats.completedCount)}
            </Text>
            <Text style={[styles.statTitle, { alignSelf: 'stretch' }]} typographyRole="heading">تکمیل‌شده</Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }]}>
            <View style={styles.statIconWrap}>
              <Wallet size={16} color="#64748b" />
            </View>
            <Text
              style={[styles.statNumber, { fontSize: 13, color: '#334155' }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
             typographyRole="preserve">
              {stats.spentMixed ? 'واحدها متفاوت‌اند' : formatStoredAmount(stats.totalSpent, stats.spentCurrencyUnit)}
            </Text>
            <Text style={[styles.statTitle, { alignSelf: 'stretch' }]} typographyRole="heading">مجموع خرید</Text>
          </View>
        </View>

        {/* Search & Sort Row */}
        <View style={styles.searchRow}>
          <View style={styles.searchInputWrap}>
            <Search size={16} color="#94a3b8" />
            <TextInput
              {...RTL_SINGLE_LINE_INPUT}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="جستجوی خدمت، محله یا..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />
            {Boolean(searchQuery) && (
              <Pressable onPress={() => setSearchQuery('')} style={styles.clearSearchBtn}>
                <X size={14} color="#64748b" />
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={() => setShowSortMenu(!showSortMenu)}
            style={[styles.sortBtn, showSortMenu && styles.sortBtnActive]}
          >
            <SlidersHorizontal size={16} color={showSortMenu ? colors.teal : '#475569'} />
          </Pressable>
        </View>

        {/* Sort Chips Bar */}
        {showSortMenu && (
          <View style={styles.sortChipsWrap}>
            <Text style={[styles.sortTitle, { flex: 1 }]} typographyRole="heading">مرتب‌سازی:</Text>
            {SORT_OPTIONS.map((opt) => (
              <Pressable
                key={opt.key}
                onPress={() => {
                  setSortOption(opt.key);
                  setShowSortMenu(false);
                }}
                style={[styles.sortChip, sortOption === opt.key && styles.sortChipActive]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    sortOption === opt.key && styles.sortChipTextActive,
                  ]}
                 typographyRole="preserve">
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* Filter Tabs */}
        <View style={styles.tabsWrap}>
          <OrderFilterTabs
            activeTab={filterTab}
            onTabChange={setFilterTab}
            stats={stats}
          />
        </View>

        {/* Orders List or Empty State */}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.teal} />
            <Text style={styles.loadingText} typographyRole="paragraph">در حال بارگذاری سفارش‌ها...</Text>
          </View>
        ) : loadError && orders.length === 0 ? (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText} typographyRole="paragraph">{loadError}</Text>
            <Pressable onPress={() => void refreshOrders()} style={styles.retryBtn} accessibilityRole="button">
              <Text style={styles.retryText} typographyRole="preserve">تلاش دوباره</Text>
            </Pressable>
          </View>
        ) : orders.length === 0 ? (
          <EmptyOrdersState
            filterTab={filterTab}
            isSearching={Boolean(searchQuery.trim())}
            onResetFilters={handleResetFilters}
            onBookService={onNavigateToBooking}
          />
        ) : (
          <View style={styles.ordersList}>
            {orders.map((item) => (
              <OrderCard
                key={item.id}
                order={item}
                onPressDetails={handleOpenDetail}
                onPressRate={() => openRatingModal(item.id)}
                onPressCancel={(ord) => {
                  setOpenWithCancel(true);
                  selectOrder(ord.id);
                }}
                onGoldenRequest={onGoldenRequest}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* Order Detail Modal */}
      <OrderDetailModal
        key={selectedOrder?.id ?? 'no-order-detail'}
        order={selectedOrder}
        visible={Boolean(selectedOrder)}
        onClose={handleCloseDetail}
        onOpenRating={(orderId) => {
          handleCloseDetail();
          openRatingModal(orderId);
        }}
        onCancelOrder={cancelOrder}
        onRespondToStart={respondToStart}
        onRespondToCompletion={respondToCompletion}
        onExtensionAnswered={() => void refreshOrders({ silent: true })}
        openCancelPrompt={openWithCancel}
      />

      {/* Order Rating Modal */}
      <OrderRatingModal
        key={activeRatingOrder?.id ?? 'no-order-rating'}
        order={activeRatingOrder}
        visible={Boolean(activeRatingOrder)}
        onClose={closeRatingModal}
        onSubmit={async (rating, comment, tags) => {
          if (!activeRatingOrder) return { success: false, error: 'سفارش انتخاب نشده' };
          if (activeRatingOrder.ratings?.customerRating) {
            return { success: false, error: 'برای این سفارش قبلاً امتیاز ثبت شده است.' };
          }
          const result = await rateOrder(activeRatingOrder.id, rating, comment, tags);
          if (result.success) setRatingNotice(true);
          return result;
        }}
      />
    </View>
  );
};

const fa = { writingDirection: 'rtl' as const, includeFontPadding: false };

const styles = StyleSheet.create({
  ratingNotice: { paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', backgroundColor: '#dcfce7' },
  ratingNoticeText: { ...fa, ...type.regular, color: '#166534', textAlign: 'right' },
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  headerRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  headerSpacer: { width: 44, flexShrink: 0 },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  title: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 20,
    alignSelf: 'stretch',
    color: '#0f172a',
    textAlign: 'center',
  },
  subtitle: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 2,
  },
  refreshBtn: {
    flexShrink: 0,
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnPressed: {
    opacity: 0.7,
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  statsRow: {
    flexDirection: 'row-reverse',
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIconWrap: {
    alignItems: 'center',
    marginBottom: 4,
  },
  statNumber: {
    ...type.bold,
    fontWeight: '400',
    fontSize: 15,
    color: colors.teal,
    marginBottom: 2,
    textAlign: 'center',
  },
  statTitle: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 10,
    color: '#64748b',
    textAlign: 'center',
  },
  searchRow: {
    flexDirection: 'row-reverse',
    gap: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 44,
    gap: 8,
  },
  searchInput: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    flex: 1,
    fontSize: 12,
    color: '#0f172a',
    textAlign: 'right',
    textAlignVertical: 'center',
    height: 42,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  sortBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortBtnActive: {
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
  },
  sortChipsWrap: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  sortTitle: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: '#475569',
    textAlign: 'center',
  },
  sortChip: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
  },
  sortChipActive: {
    backgroundColor: colors.teal,
  },
  sortChipText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 11,
    color: '#64748b',
  },
  sortChipTextActive: {
    ...type.bold,
    fontWeight: '400',
    color: '#fff',
  },
  tabsWrap: {
    marginBottom: 14,
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    ...type.regular,
    ...fa,
    fontWeight: '400',
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  retryText: {
    ...type.bold,
    ...fa,
    fontWeight: '400',
    color: '#0f766e',
    textAlign: 'center',
  },
  ordersList: {
    gap: 4,
  },
});
