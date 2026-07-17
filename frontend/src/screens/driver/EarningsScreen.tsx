// src/screens/driver/EarningsScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { paymentService } from '../../services/paymentService';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingOverlay } from '../../components/common/LoadingOverlay';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import { formatCurrency, formatDateTime, getPaymentStatusColor } from '../../utils/helpers';

export function EarningsScreen() {
  const {
    data: payouts = [],
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['driver-payouts'],
    queryFn: paymentService.getDriverPayouts,
  });

  const totalEarned = payouts
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0);

  const pendingAmount = payouts
    .filter((p) => p.status === 'pending')
    .reduce((sum, p) => sum + p.amount, 0);

  const todayStr = new Date().toDateString();
  const todayEarnings = payouts
    .filter(
      (p) => p.status === 'paid' && new Date(p.createdAt).toDateString() === todayStr,
    )
    .reduce((sum, p) => sum + p.amount, 0);

  if (isLoading) return <LoadingOverlay message="Loading earnings…" />;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Earnings</Text>
      </View>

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
        {/* Summary cards */}
        <View style={styles.summaryGrid}>
          <Card style={[styles.summaryCard, styles.summaryCardPrimary]}>
            <Ionicons name="wallet" size={22} color={COLORS.primary} />
            <Text style={styles.summaryValue}>{formatCurrency(totalEarned)}</Text>
            <Text style={styles.summaryLabel}>Total Earned</Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Ionicons name="today-outline" size={22} color={COLORS.info} />
            <Text style={[styles.summaryValue, { color: COLORS.info }]}>
              {formatCurrency(todayEarnings)}
            </Text>
            <Text style={styles.summaryLabel}>Today</Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Ionicons name="time-outline" size={22} color={COLORS.warning} />
            <Text style={[styles.summaryValue, { color: COLORS.warning }]}>
              {formatCurrency(pendingAmount)}
            </Text>
            <Text style={styles.summaryLabel}>Pending</Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Ionicons name="receipt-outline" size={22} color={COLORS.success} />
            <Text style={[styles.summaryValue, { color: COLORS.success }]}>
              {payouts.length}
            </Text>
            <Text style={styles.summaryLabel}>Total Rides</Text>
          </Card>
        </View>

        {/* Payout history */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payout History</Text>
          {payouts.length === 0 ? (
            <EmptyState
              icon="wallet-outline"
              title="No earnings yet"
              subtitle="Complete rides and request payment to see your earnings here."
            />
          ) : (
            payouts.map((payout) => (
              <Card key={payout.id} style={styles.payoutCard}>
                <View style={styles.payoutRow}>
                  <View style={styles.payoutIconWrap}>
                    <Ionicons name="cash" size={20} color={COLORS.primary} />
                  </View>
                  <View style={styles.payoutInfo}>
                    <Text style={styles.payoutAmount}>{formatCurrency(payout.amount)}</Text>
                    <Text style={styles.payoutDate}>{formatDateTime(payout.createdAt)}</Text>
                  </View>
                  <Badge
                    label={payout.status}
                    color={payout.status === 'paid' ? COLORS.success : COLORS.warning}
                  />
                </View>
              </Card>
            ))
          )}
        </View>
      </ScrollView>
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
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 100 },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  summaryCard: {
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.lg,
  },
  summaryCardPrimary: {
    borderColor: COLORS.primary + '40',
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.primary,
  },
  summaryLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  section: { gap: SPACING.md },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  payoutCard: { padding: SPACING.md },
  payoutRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  payoutIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary + '18',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payoutInfo: { flex: 1 },
  payoutAmount: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  payoutDate: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
});
