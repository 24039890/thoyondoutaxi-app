// src/screens/admin/RideMonitorScreen.tsx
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
import { Badge } from '../../components/common/Badge';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingOverlay } from '../../components/common/LoadingOverlay';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import { getRideStatusColor, getRideStatusLabel, formatDateTime } from '../../utils/helpers';
import type { Ride } from '../../types';

export function RideMonitorScreen() {
  const { data: activeRides = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['admin-active-rides'],
    queryFn: adminService.getActiveRides,
    refetchInterval: 10_000,
  });

  if (isLoading) return <LoadingOverlay message="Loading live rides…" />;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Ride Monitor</Text>
          <Text style={styles.headerSub}>
            {activeRides.length} active ride{activeRides.length !== 1 ? 's' : ''}
          </Text>
        </View>
        <View style={styles.livePill}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>LIVE</Text>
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
        {activeRides.length === 0 ? (
          <EmptyState
            icon="car-outline"
            title="No active rides"
            subtitle="Live rides will appear here as they happen."
          />
        ) : (
          activeRides.map((ride) => <RideMonitorCard key={ride.id} ride={ride} />)
        )}
      </ScrollView>
    </View>
  );
}

function RideMonitorCard({ ride }: { ride: Ride }) {
  const statusColor = getRideStatusColor(ride.status);

  return (
    <Card style={styles.rideCard}>
      {/* Status bar accent */}
      <View style={[styles.statusAccent, { backgroundColor: statusColor }]} />

      <View style={styles.rideCardInner}>
        {/* Header row */}
        <View style={styles.rideCardHeader}>
          <Text style={styles.rideId}>#{ride.id.slice(0, 8).toUpperCase()}</Text>
          <Badge label={getRideStatusLabel(ride.status)} color={statusColor} />
        </View>

        {/* Route */}
        <View style={styles.routeSection}>
          <View style={styles.routeRow}>
            <Ionicons name="radio-button-on" size={14} color={COLORS.primary} />
            <Text style={styles.routeAddress} numberOfLines={1}>
              {ride.pickupAddress}
            </Text>
          </View>
          <View style={styles.routeConnector} />
          <View style={styles.routeRow}>
            <Ionicons name="location" size={14} color={COLORS.secondary} />
            <Text style={styles.routeAddress} numberOfLines={1}>
              {ride.dropoffAddress}
            </Text>
          </View>
        </View>

        {/* Participants */}
        <View style={styles.participantsRow}>
          <View style={styles.participant}>
            <View style={[styles.participantDot, { backgroundColor: COLORS.passenger }]} />
            <Text style={styles.participantName}>
              {ride.passenger?.fullName ?? '—'}
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={12} color={COLORS.textMuted} />
          <View style={styles.participant}>
            <View style={[styles.participantDot, { backgroundColor: COLORS.driver }]} />
            <Text style={styles.participantName}>
              {ride.driver?.fullName ?? 'Unassigned'}
            </Text>
          </View>
        </View>

        {/* Timestamps */}
        <View style={styles.timestampRow}>
          <Ionicons name="time-outline" size={12} color={COLORS.textMuted} />
          <Text style={styles.timestamp}>
            Requested: {formatDateTime(ride.requestedAt)}
          </Text>
        </View>
        {ride.acceptedAt && (
          <View style={styles.timestampRow}>
            <Ionicons name="checkmark-circle-outline" size={12} color={COLORS.success} />
            <Text style={styles.timestamp}>
              Accepted: {formatDateTime(ride.acceptedAt)}
            </Text>
          </View>
        )}
      </View>
    </Card>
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
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.error + '18',
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderWidth: 1,
    borderColor: COLORS.error + '33',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.error,
  },
  liveText: { fontSize: 11, fontWeight: '800', color: COLORS.error, letterSpacing: 1 },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 100 },
  rideCard: {
    padding: 0,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  statusAccent: {
    width: 4,
    borderTopLeftRadius: RADIUS.lg,
    borderBottomLeftRadius: RADIUS.lg,
  },
  rideCardInner: {
    flex: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  rideCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rideId: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1,
  },
  routeSection: { gap: 2 },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  routeConnector: {
    width: 2,
    height: 12,
    backgroundColor: COLORS.border,
    marginLeft: 6,
  },
  routeAddress: { fontSize: 13, color: COLORS.textSecondary, flex: 1 },
  participantsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  participant: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flex: 1 },
  participantDot: { width: 8, height: 8, borderRadius: 4 },
  participantName: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
  timestampRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  timestamp: { fontSize: 11, color: COLORS.textMuted },
});
