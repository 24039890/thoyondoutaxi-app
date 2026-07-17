// src/screens/shared/HistoryScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { rideService } from '../../services/rideService';
import { paymentService } from '../../services/paymentService';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingOverlay } from '../../components/common/LoadingOverlay';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import {
  formatDateTime,
  formatCurrency,
  getRideStatusColor,
  getRideStatusLabel,
  getPaymentStatusColor,
} from '../../utils/helpers';

type Tab = 'rides' | 'payments';

export function HistoryScreen() {
  const [activeTab, setActiveTab] = useState<Tab>('rides');

  const { data: rides = [], isLoading: ridesLoading, refetch: refetchRides, isRefetching: ridesRefetching } = useQuery({
    queryKey: ['my-rides'],
    queryFn: rideService.getMyRides,
    enabled: activeTab === 'rides',
  });

  const { data: payments = [], isLoading: paymentsLoading, refetch: refetchPayments, isRefetching: paymentsRefetching } = useQuery({
    queryKey: ['payment-history'],
    queryFn: paymentService.getPaymentHistory,
    enabled: activeTab === 'payments',
  });

  const isLoading = activeTab === 'rides' ? ridesLoading : paymentsLoading;
  const isRefetching = activeTab === 'rides' ? ridesRefetching : paymentsRefetching;
  const refetch = activeTab === 'rides' ? refetchRides : refetchPayments;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>History</Text>
      </View>

      {/* Tab switcher */}
      <View style={styles.tabs}>
        {(['rides', 'payments'] as Tab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}
            activeOpacity={0.8}
          >
            <Ionicons
              name={tab === 'rides' ? 'car-outline' : 'receipt-outline'}
              size={16}
              color={activeTab === tab ? COLORS.primary : COLORS.textMuted}
            />
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
              {tab === 'rides' ? 'Rides' : 'Payments'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <LoadingOverlay message={`Loading ${activeTab}…`} />
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={COLORS.primary}
            />
          }
        >
          {activeTab === 'rides' ? (
            rides.length === 0 ? (
              <EmptyState
                icon="car-outline"
                title="No rides yet"
                subtitle="Your completed rides will appear here."
              />
            ) : (
              rides.map((ride) => (
                <Card key={ride.id} style={styles.historyCard}>
                  <View style={styles.historyCardHeader}>
                    <View style={styles.historyIcon}>
                      <Ionicons name="car" size={18} color={COLORS.primary} />
                    </View>
                    <View style={styles.historyInfo}>
                      <Text style={styles.historyDate}>{formatDateTime(ride.requestedAt)}</Text>
                      <Badge
                        label={getRideStatusLabel(ride.status)}
                        color={getRideStatusColor(ride.status)}
                      />
                    </View>
                  </View>
                  <View style={styles.routeSection}>
                    <View style={styles.routeRow}>
                      <View style={[styles.routeDot, { backgroundColor: COLORS.primary }]} />
                      <Text style={styles.routeText} numberOfLines={1}>{ride.pickupAddress}</Text>
                    </View>
                    <View style={styles.routeConnector} />
                    <View style={styles.routeRow}>
                      <View style={[styles.routeDot, { backgroundColor: COLORS.secondary }]} />
                      <Text style={styles.routeText} numberOfLines={1}>{ride.dropoffAddress}</Text>
                    </View>
                  </View>
                </Card>
              ))
            )
          ) : payments.length === 0 ? (
            <EmptyState
              icon="receipt-outline"
              title="No payments yet"
              subtitle="Your payment history will appear here."
            />
          ) : (
            payments.map((payment) => (
              <Card key={payment.id} style={styles.historyCard}>
                <View style={styles.historyCardHeader}>
                  <View style={[styles.historyIcon, { backgroundColor: COLORS.success + '18' }]}>
                    <Ionicons name="card" size={18} color={COLORS.success} />
                  </View>
                  <View style={styles.historyInfo}>
                    <Text style={styles.paymentAmount}>{formatCurrency(payment.totalAmount)}</Text>
                    <Text style={styles.historyDate}>{formatDateTime(payment.createdAt)}</Text>
                  </View>
                  <Badge
                    label={payment.status}
                    color={getPaymentStatusColor(payment.status)}
                  />
                </View>
                <View style={styles.paymentMeta}>
                  <Text style={styles.paymentMetaText}>
                    Fare: {formatCurrency(payment.agreedFare)} + R{payment.platformFee} fee
                  </Text>
                </View>
              </Card>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 56,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: 24, fontWeight: '900', color: COLORS.textPrimary },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabActive: {
    borderColor: COLORS.primary + '50',
    backgroundColor: COLORS.primary + '14',
  },
  tabText: { fontSize: 13, fontWeight: '600', color: COLORS.textMuted },
  tabTextActive: { color: COLORS.primary },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 100 },
  historyCard: { gap: SPACING.md },
  historyCardHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  historyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary + '18',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyInfo: { flex: 1, gap: SPACING.xs },
  historyDate: { fontSize: 12, color: COLORS.textMuted },
  paymentAmount: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary },
  paymentMeta: { paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.border },
  paymentMetaText: { fontSize: 12, color: COLORS.textMuted },
  routeSection: { gap: 2 },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  routeDot: { width: 8, height: 8, borderRadius: 4 },
  routeConnector: { width: 2, height: 12, backgroundColor: COLORS.border, marginLeft: 3 },
  routeText: { fontSize: 13, color: COLORS.textSecondary, flex: 1 },
});
