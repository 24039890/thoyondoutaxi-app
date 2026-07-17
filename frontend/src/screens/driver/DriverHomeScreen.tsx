// src/screens/driver/DriverHomeScreen.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  TextInput,
  Modal,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useAuthStore } from '../../stores/authStore';
import { useRideStore } from '../../stores/rideStore';
import { useLocation } from '../../hooks/useLocation';
import { useDriverLocationBroadcast } from '../../hooks/useDriverLocationBroadcast';
import { useDriverRideSocket } from '../../hooks/useRideSocket';
import { rideService } from '../../services/rideService';
import { paymentService } from '../../services/paymentService';
import { socketService } from '../../services/socketService';
import { extractApiError } from '../../services/apiClient';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Avatar } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { COLORS, SPACING, RADIUS, PLATFORM_FEE, SHADOWS } from '../../utils/constants';
import {
  formatCurrency,
  getRideStatusColor,
  getRideStatusLabel,
  formatDateTime,
} from '../../utils/helpers';
import type { Ride } from '../../types';

export function DriverHomeScreen() {
  const { user } = useAuthStore();
  const { isOnline, setIsOnline, currentRide, setCurrentRide } = useRideStore();
  const { location } = useLocation();
  const queryClient = useQueryClient();

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [agreedFare, setAgreedFare] = useState('');
  const [fareError, setFareError] = useState('');

  // Broadcast location only when online and in an active ride
  useDriverLocationBroadcast({
    rideId: currentRide?.id ?? '',
    enabled: isOnline && !!currentRide && currentRide.status === 'in_progress',
  });

  useDriverRideSocket(currentRide?.id ?? null);

  // Available rides query
  const {
    data: availableRides = [],
    isLoading: ridesLoading,
    refetch: refetchRides,
  } = useQuery({
    queryKey: ['available-rides'],
    queryFn: rideService.getAvailableRides,
    enabled: isOnline && !currentRide,
    refetchInterval: 8_000,
  });

  // Toggle online/offline
  const handleToggleOnline = useCallback(async () => {
    if (!location) {
      Alert.alert('Location Required', 'Enable location access to go online.');
      return;
    }
    const next = !isOnline;
    setIsOnline(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (next) {
      socketService.driverOnline({ latitude: location.latitude, longitude: location.longitude });
    } else {
      socketService.driverOffline();
    }
  }, [isOnline, location, setIsOnline]);

  // Accept ride
  const acceptMutation = useMutation({
    mutationFn: (rideId: string) => rideService.acceptRide(rideId),
    onSuccess: (ride) => {
      setCurrentRide(ride);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      queryClient.invalidateQueries({ queryKey: ['available-rides'] });
    },
    onError: (err) => Alert.alert('Error', extractApiError(err)),
  });

  // Update ride status
  const statusMutation = useMutation({
    mutationFn: ({ rideId, status }: { rideId: string; status: string }) =>
      rideService.updateRideStatus(rideId, status as any),
    onSuccess: (ride) => {
      setCurrentRide(ride);
      queryClient.invalidateQueries({ queryKey: ['available-rides'] });
    },
    onError: (err) => Alert.alert('Error', extractApiError(err)),
  });

  // Request payment
  const paymentMutation = useMutation({
    mutationFn: (payload: { rideId: string; agreedFare: number }) =>
      paymentService.requestPayment(payload),
    onSuccess: (res) => {
      setShowPaymentModal(false);
      setAgreedFare('');
      Alert.alert(
        'Payment Requested',
        `Passenger notified.\nTotal: ${formatCurrency(res.totalAmount)} (incl. R${PLATFORM_FEE} fee)`,
      );
    },
    onError: (err) => Alert.alert('Payment Error', extractApiError(err)),
  });

  const handleRequestPayment = () => {
    const fareNum = parseFloat(agreedFare);
    if (!agreedFare || isNaN(fareNum) || fareNum <= 0) {
      setFareError('Enter a valid fare amount');
      return;
    }
    if (fareNum < 5) {
      setFareError('Minimum fare is R5');
      return;
    }
    setFareError('');
    if (!currentRide) return;
    paymentMutation.mutate({ rideId: currentRide.id, agreedFare: fareNum });
  };

  const driverInfo = user as any;
  const isPending = driverInfo?.driverStatus === 'pending';

  if (isPending) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Drive</Text>
        </View>
        <EmptyState
          icon="time-outline"
          title="Pending Approval"
          subtitle="Your driver application is under review. You'll be notified once approved by an admin."
        >
          <Badge label="Pending Review" color={COLORS.warning} style={{ marginTop: SPACING.md }} />
        </EmptyState>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Drive</Text>
          <Text style={styles.headerSub}>
            {isOnline ? '🟢 Online' : '⚫ Offline'}
          </Text>
        </View>
        <View style={styles.onlineToggleWrap}>
          <Text style={styles.toggleLabel}>{isOnline ? 'Online' : 'Go Online'}</Text>
          <Switch
            value={isOnline}
            onValueChange={handleToggleOnline}
            trackColor={{ false: COLORS.bgElevated, true: COLORS.primary + '50' }}
            thumbColor={isOnline ? COLORS.primary : COLORS.textMuted}
          />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={ridesLoading}
            onRefresh={refetchRides}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Current active ride */}
        {currentRide && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Active Ride</Text>
            <Card elevated style={styles.activeRideCard}>
              <View style={styles.activeRideTop}>
                <Avatar name={currentRide.passenger?.fullName ?? 'Passenger'} size={48} />
                <View style={styles.activeRideInfo}>
                  <Text style={styles.passengerName}>
                    {currentRide.passenger?.fullName ?? 'Passenger'}
                  </Text>
                  <Badge
                    label={getRideStatusLabel(currentRide.status)}
                    color={getRideStatusColor(currentRide.status)}
                  />
                </View>
              </View>

              <View style={styles.rideRoute}>
                <View style={styles.routeRow}>
                  <View style={[styles.dot, { backgroundColor: COLORS.primary }]} />
                  <Text style={styles.routeText} numberOfLines={1}>
                    {currentRide.pickupAddress}
                  </Text>
                </View>
                <View style={styles.routeConnector} />
                <View style={styles.routeRow}>
                  <View style={[styles.dot, { backgroundColor: COLORS.secondary }]} />
                  <Text style={styles.routeText} numberOfLines={1}>
                    {currentRide.dropoffAddress}
                  </Text>
                </View>
              </View>

              {/* Status action buttons */}
              <View style={styles.actionRow}>
                {currentRide.status === 'accepted' && (
                  <Button
                    label="I've Arrived"
                    size="sm"
                    onPress={() =>
                      statusMutation.mutate({ rideId: currentRide.id, status: 'driver_arrived' })
                    }
                    loading={statusMutation.isPending}
                    style={styles.flex}
                  />
                )}
                {currentRide.status === 'driver_arrived' && (
                  <Button
                    label="Start Ride"
                    size="sm"
                    onPress={() =>
                      statusMutation.mutate({ rideId: currentRide.id, status: 'in_progress' })
                    }
                    loading={statusMutation.isPending}
                    style={styles.flex}
                  />
                )}
                {currentRide.status === 'in_progress' && (
                  <>
                    <Button
                      label="Complete Ride"
                      size="sm"
                      variant="secondary"
                      onPress={() =>
                        statusMutation.mutate({ rideId: currentRide.id, status: 'completed' })
                      }
                      loading={statusMutation.isPending}
                      style={styles.flex}
                    />
                  </>
                )}
                {currentRide.status === 'completed' && (
                  <Button
                    label="Request Payment"
                    size="sm"
                    onPress={() => setShowPaymentModal(true)}
                    style={styles.flex}
                    icon={<Ionicons name="wallet" size={16} color={COLORS.textInverse} />}
                  />
                )}
              </View>
            </Card>
          </View>
        )}

        {/* Available rides */}
        {isOnline && !currentRide && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Available Rides</Text>
            {ridesLoading ? (
              <ActivityIndicator color={COLORS.primary} />
            ) : availableRides.length === 0 ? (
              <EmptyState
                icon="car-outline"
                title="No rides yet"
                subtitle="Stay online — ride requests will appear here"
              />
            ) : (
              availableRides.map((ride) => (
                <RideRequestCard
                  key={ride.id}
                  ride={ride}
                  onAccept={() => acceptMutation.mutate(ride.id)}
                  isAccepting={acceptMutation.isPending}
                />
              ))
            )}
          </View>
        )}

        {!isOnline && !currentRide && (
          <EmptyState
            icon="power-outline"
            title="You're Offline"
            subtitle="Toggle the switch above to start receiving ride requests"
          />
        )}
      </ScrollView>

      {/* Payment Request Modal */}
      <Modal visible={showPaymentModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.paymentModal}>
            <View style={styles.paymentModalHeader}>
              <Text style={styles.paymentModalTitle}>Request Payment</Text>
              <TouchableOpacity onPress={() => setShowPaymentModal(false)}>
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.paymentModalSub}>
              Enter the fare you agreed with the passenger.
            </Text>

            <View style={styles.fareInputWrap}>
              <Text style={styles.currencyPrefix}>R</Text>
              <TextInput
                style={styles.fareInput}
                value={agreedFare}
                onChangeText={(t) => {
                  setAgreedFare(t);
                  setFareError('');
                }}
                placeholder="0.00"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="decimal-pad"
                autoFocus
              />
            </View>
            {fareError ? <Text style={styles.fareError}>{fareError}</Text> : null}

            {agreedFare && !fareError && parseFloat(agreedFare) > 0 && (
              <View style={styles.fareBreakdown}>
                <View style={styles.fareRow}>
                  <Text style={styles.fareLabel}>Your agreed fare</Text>
                  <Text style={styles.fareValue}>{formatCurrency(parseFloat(agreedFare))}</Text>
                </View>
                <View style={styles.fareRow}>
                  <Text style={styles.fareLabel}>+ Platform fee</Text>
                  <Text style={styles.fareValue}>{formatCurrency(PLATFORM_FEE)}</Text>
                </View>
                <View style={[styles.fareRow, styles.fareTotalRow]}>
                  <Text style={styles.fareTotalLabel}>Passenger pays</Text>
                  <Text style={styles.fareTotalValue}>
                    {formatCurrency(parseFloat(agreedFare) + PLATFORM_FEE)}
                  </Text>
                </View>
                <View style={styles.fareRow}>
                  <Text style={styles.fareLabel}>You receive</Text>
                  <Text style={[styles.fareValue, { color: COLORS.success }]}>
                    {formatCurrency(parseFloat(agreedFare))}
                  </Text>
                </View>
              </View>
            )}

            <Button
              label="Send Payment Request"
              onPress={handleRequestPayment}
              loading={paymentMutation.isPending}
              size="lg"
              style={{ marginTop: SPACING.md }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

interface RideRequestCardProps {
  ride: Ride;
  onAccept: () => void;
  isAccepting: boolean;
}

function RideRequestCard({ ride, onAccept, isAccepting }: RideRequestCardProps) {
  return (
    <Card style={styles.rideRequestCard}>
      <View style={styles.rideRequestTop}>
        <Avatar name={ride.passenger?.fullName ?? 'Passenger'} size={40} color={COLORS.passenger} />
        <View style={{ flex: 1 }}>
          <Text style={styles.requestPassenger}>
            {ride.passenger?.fullName ?? 'Passenger'}
          </Text>
          <Text style={styles.requestTime}>{formatDateTime(ride.requestedAt)}</Text>
        </View>
      </View>
      <View style={styles.requestRoute}>
        <Text style={styles.requestRouteText} numberOfLines={1}>
          📍 {ride.pickupAddress}
        </Text>
        <Text style={styles.requestRouteText} numberOfLines={1}>
          🏁 {ride.dropoffAddress}
        </Text>
      </View>
      <Button
        label="Accept Ride"
        size="sm"
        onPress={onAccept}
        loading={isAccepting}
        style={{ marginTop: SPACING.sm }}
      />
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
  onlineToggleWrap: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  toggleLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 100 },
  section: { gap: SPACING.md },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  activeRideCard: { gap: SPACING.md },
  activeRideTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  activeRideInfo: { flex: 1, gap: SPACING.xs },
  passengerName: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  rideRoute: { gap: 4 },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  routeConnector: { width: 2, height: 14, backgroundColor: COLORS.border, marginLeft: 3 },
  routeText: { fontSize: 13, color: COLORS.textSecondary, flex: 1 },
  actionRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  flex: { flex: 1 },
  rideRequestCard: { gap: SPACING.sm },
  rideRequestTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  requestPassenger: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  requestTime: { fontSize: 11, color: COLORS.textMuted },
  requestRoute: { gap: 4 },
  requestRouteText: { fontSize: 12, color: COLORS.textSecondary },
  modalOverlay: {
    flex: 1,
    backgroundColor: '#000000AA',
    justifyContent: 'flex-end',
  },
  paymentModal: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.md,
  },
  paymentModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paymentModalTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textPrimary },
  paymentModalSub: { fontSize: 13, color: COLORS.textMuted },
  fareInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgInput,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
  },
  currencyPrefix: { fontSize: 24, fontWeight: '700', color: COLORS.primary, marginRight: SPACING.xs },
  fareInput: { flex: 1, fontSize: 32, fontWeight: '700', color: COLORS.textPrimary, paddingVertical: SPACING.md },
  fareError: { fontSize: 12, color: COLORS.error },
  fareBreakdown: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  fareRow: { flexDirection: 'row', justifyContent: 'space-between' },
  fareLabel: { fontSize: 13, color: COLORS.textMuted },
  fareValue: { fontSize: 13, fontWeight: '600', color: COLORS.textPrimary },
  fareTotalRow: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    marginTop: SPACING.xs,
  },
  fareTotalLabel: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  fareTotalValue: { fontSize: 16, fontWeight: '900', color: COLORS.primary },
});
