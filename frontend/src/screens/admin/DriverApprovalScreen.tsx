// src/screens/admin/DriverApprovalScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Modal,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services/adminService';
import { extractApiError } from '../../services/apiClient';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Avatar } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingOverlay } from '../../components/common/LoadingOverlay';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import { formatDate, getDriverStatusColor } from '../../utils/helpers';
import type { PendingDriver } from '../../types';

export function DriverApprovalScreen() {
  const queryClient = useQueryClient();
  const [selectedDriver, setSelectedDriver] = useState<PendingDriver | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');

  const { data: pendingDrivers = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['pending-drivers'],
    queryFn: adminService.getPendingDrivers,
    refetchInterval: 30_000,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: 'approved' | 'rejected'; reason?: string }) =>
      adminService.updateDriverStatus(id, status, reason),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['pending-drivers'] });
      queryClient.invalidateQueries({ queryKey: ['admin-metrics'] });
      setSelectedDriver(null);
      setShowRejectModal(false);
      setRejectReason('');
      Alert.alert(
        vars.status === 'approved' ? '✅ Driver Approved' : '❌ Driver Rejected',
        vars.status === 'approved'
          ? 'The driver can now go online and accept rides.'
          : 'The driver has been notified.',
      );
    },
    onError: (err) => Alert.alert('Error', extractApiError(err)),
  });

  const handleApprove = (driver: PendingDriver) => {
    Alert.alert(
      'Approve Driver',
      `Approve ${driver.user.fullName} as a driver?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: () => statusMutation.mutate({ id: driver.userId, status: 'approved' }),
        },
      ],
    );
  };

  const handleReject = () => {
    if (!selectedDriver) return;
    if (!rejectReason.trim()) {
      Alert.alert('Reason Required', 'Please provide a reason for rejection.');
      return;
    }
    statusMutation.mutate({
      id: selectedDriver.userId,
      status: 'rejected',
      reason: rejectReason.trim(),
    });
  };

  if (isLoading) return <LoadingOverlay message="Loading applications…" />;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Driver Approvals</Text>
        {pendingDrivers.length > 0 && (
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{pendingDrivers.length}</Text>
          </View>
        )}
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
        {pendingDrivers.length === 0 ? (
          <EmptyState
            icon="checkmark-circle-outline"
            title="All caught up!"
            subtitle="No pending driver applications right now."
          />
        ) : (
          pendingDrivers.map((driver) => (
            <DriverCard
              key={driver.id}
              driver={driver}
              onApprove={() => handleApprove(driver)}
              onReject={() => {
                setSelectedDriver(driver);
                setShowRejectModal(true);
              }}
              isUpdating={statusMutation.isPending}
            />
          ))
        )}
      </ScrollView>

      {/* Reject Modal */}
      <Modal visible={showRejectModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.rejectModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reject Application</Text>
              <TouchableOpacity onPress={() => setShowRejectModal(false)}>
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            {selectedDriver && (
              <Text style={styles.modalSub}>
                Rejecting {selectedDriver.user.fullName}'s application
              </Text>
            )}

            <View style={styles.reasonWrap}>
              <Text style={styles.reasonLabel}>Reason for rejection</Text>
              <TextInput
                style={styles.reasonInput}
                value={rejectReason}
                onChangeText={setRejectReason}
                placeholder="e.g. Invalid licence, incomplete documents…"
                placeholderTextColor={COLORS.textMuted}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
            </View>

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setShowRejectModal(false)}
                style={styles.flex}
              />
              <Button
                label="Reject"
                variant="danger"
                onPress={handleReject}
                loading={statusMutation.isPending}
                style={styles.flex}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

interface DriverCardProps {
  driver: PendingDriver;
  onApprove: () => void;
  onReject: () => void;
  isUpdating: boolean;
}

function DriverCard({ driver, onApprove, onReject, isUpdating }: DriverCardProps) {
  const [expanded, setExpanded] = useState(false);

  const fields: { label: string; value: string }[] = [
    { label: 'ID Number', value: driver.idNumber },
    { label: 'Licence', value: driver.licenseNumber },
    { label: 'Vehicle', value: `${driver.vehicleYear} ${driver.vehicleColor} ${driver.vehicleMake} ${driver.vehicleModel}` },
    { label: 'Plate', value: driver.licensePlate },
    { label: 'Applied', value: formatDate(driver.createdAt) },
  ];

  return (
    <Card style={styles.driverCard}>
      <TouchableOpacity style={styles.driverCardTop} onPress={() => setExpanded((e) => !e)} activeOpacity={0.8}>
        <Avatar name={driver.user.fullName} size={48} color={COLORS.driver} />
        <View style={styles.driverCardInfo}>
          <Text style={styles.driverName}>{driver.user.fullName}</Text>
          <Text style={styles.driverEmail}>{driver.user.email}</Text>
          <Text style={styles.driverPhone}>{driver.user.phone}</Text>
        </View>
        <View style={styles.driverCardRight}>
          <Badge label={driver.status} color={getDriverStatusColor(driver.status)} />
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.textMuted}
          />
        </View>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.detailsSection}>
          {fields.map((f) => (
            <View key={f.label} style={styles.detailRow}>
              <Text style={styles.detailLabel}>{f.label}</Text>
              <Text style={styles.detailValue}>{f.value}</Text>
            </View>
          ))}
        </View>
      )}

      {driver.status === 'pending' && (
        <View style={styles.driverActions}>
          <Button
            label="Reject"
            variant="danger"
            size="sm"
            onPress={onReject}
            disabled={isUpdating}
            style={styles.flex}
          />
          <Button
            label="Approve"
            size="sm"
            onPress={onApprove}
            loading={isUpdating}
            style={styles.flex}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: 56,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: 24, fontWeight: '900', color: COLORS.textPrimary },
  countBadge: {
    backgroundColor: COLORS.warning,
    borderRadius: RADIUS.full,
    minWidth: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xs,
  },
  countText: { fontSize: 12, fontWeight: '700', color: COLORS.black },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 100 },
  driverCard: { gap: SPACING.md },
  driverCardTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  driverCardInfo: { flex: 1 },
  driverName: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  driverEmail: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  driverPhone: { fontSize: 12, color: COLORS.textMuted },
  driverCardRight: { alignItems: 'flex-end', gap: SPACING.xs },
  detailsSection: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  detailLabel: { fontSize: 12, color: COLORS.textMuted, flex: 0.4 },
  detailValue: { fontSize: 12, fontWeight: '600', color: COLORS.textPrimary, flex: 0.6, textAlign: 'right' },
  driverActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  flex: { flex: 1 },
  modalOverlay: { flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' },
  rejectModal: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.md,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textPrimary },
  modalSub: { fontSize: 13, color: COLORS.textMuted },
  reasonWrap: { gap: SPACING.sm },
  reasonLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  reasonInput: {
    backgroundColor: COLORS.bgInput,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    padding: SPACING.md,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 80,
  },
  modalActions: { flexDirection: 'row', gap: SPACING.sm },
});
