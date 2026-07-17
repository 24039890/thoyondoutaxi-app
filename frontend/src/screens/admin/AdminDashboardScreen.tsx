// src/screens/admin/AdminDashboardScreen.tsx
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services/adminService';
import { Card } from '../../components/common/Card';
import { LoadingOverlay } from '../../components/common/LoadingOverlay';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import { formatCurrency } from '../../utils/helpers';

interface MetricTileProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | number;
  color?: string;
  sub?: string;
}

function MetricTile({ icon, label, value, color = COLORS.primary, sub }: MetricTileProps) {
  return (
    <Card style={styles.metricTile}>
      <View style={[styles.metricIcon, { backgroundColor: color + '18' }]}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {sub && <Text style={styles.metricSub}>{sub}</Text>}
    </Card>
  );
}

export function AdminDashboardScreen() {
  const {
    data: metrics,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['admin-metrics'],
    queryFn: adminService.getMetrics,
    refetchInterval: 30_000,
  });

  if (isLoading) return <LoadingOverlay message="Loading dashboard…" />;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Dashboard</Text>
          <Text style={styles.headerSub}>CampusRide · UNIVEN</Text>
        </View>
        <View style={styles.adminBadge}>
          <Ionicons name="shield" size={14} color={COLORS.admin} />
          <Text style={styles.adminBadgeText}>Admin</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={refetch}
            tintColor={COLORS.admin}
          />
        }
      >
        {/* Revenue */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Revenue</Text>
          <View style={styles.tileRow}>
            <MetricTile
              icon="cash"
              label="Total Revenue"
              value={formatCurrency(metrics?.totalRevenue ?? 0)}
              color={COLORS.success}
            />
            <MetricTile
              icon="today"
              label="Today"
              value={formatCurrency(metrics?.revenueToday ?? 0)}
              color={COLORS.info}
            />
          </View>
        </View>

        {/* Rides */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Rides</Text>
          <View style={styles.tileRow}>
            <MetricTile
              icon="car"
              label="Total Rides"
              value={metrics?.totalRides ?? 0}
              color={COLORS.primary}
            />
            <MetricTile
              icon="pulse"
              label="Active Now"
              value={metrics?.activeRides ?? 0}
              color={COLORS.secondary}
            />
          </View>
          <View style={styles.tileRow}>
            <MetricTile
              icon="calendar"
              label="Rides Today"
              value={metrics?.ridestoday ?? 0}
              color={COLORS.driver}
            />
          </View>
        </View>

        {/* Users */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Users</Text>
          <View style={styles.tileRow}>
            <MetricTile
              icon="people"
              label="Total Users"
              value={metrics?.totalUsers ?? 0}
              color={COLORS.passenger}
            />
            <MetricTile
              icon="person-add"
              label="Total Drivers"
              value={metrics?.totalDrivers ?? 0}
              color={COLORS.driver}
            />
          </View>
          <View style={styles.tileRow}>
            <MetricTile
              icon="radio-button-on"
              label="Active Drivers"
              value={metrics?.activeDrivers ?? 0}
              color={COLORS.success}
              sub="Online now"
            />
            <MetricTile
              icon="time"
              label="Pending Approval"
              value={metrics?.pendingDrivers ?? 0}
              color={COLORS.warning}
              sub="Awaiting review"
            />
          </View>
        </View>

        {/* Quick alerts */}
        {(metrics?.pendingDrivers ?? 0) > 0 && (
          <Card style={styles.alertCard}>
            <View style={styles.alertRow}>
              <Ionicons name="alert-circle" size={20} color={COLORS.warning} />
              <View style={styles.alertText}>
                <Text style={styles.alertTitle}>
                  {metrics!.pendingDrivers} driver application
                  {metrics!.pendingDrivers !== 1 ? 's' : ''} awaiting review
                </Text>
                <Text style={styles.alertSub}>
                  Go to Approvals tab to review
                </Text>
              </View>
            </View>
          </Card>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 56,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: 24, fontWeight: '900', color: COLORS.textPrimary },
  headerSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.admin + '18',
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderWidth: 1,
    borderColor: COLORS.admin + '33',
  },
  adminBadgeText: { fontSize: 12, fontWeight: '700', color: COLORS.admin },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 100 },
  section: { gap: SPACING.sm },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  tileRow: { flexDirection: 'row', gap: SPACING.sm },
  metricTile: {
    flex: 1,
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.lg,
  },
  metricIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  metricValue: { fontSize: 22, fontWeight: '900' },
  metricLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
    fontWeight: '600',
  },
  metricSub: { fontSize: 10, color: COLORS.textMuted, textAlign: 'center' },
  alertCard: {
    borderColor: COLORS.warning + '40',
    backgroundColor: COLORS.warning + '0A',
  },
  alertRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  alertText: { flex: 1 },
  alertTitle: { fontSize: 14, fontWeight: '700', color: COLORS.warning },
  alertSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
});
