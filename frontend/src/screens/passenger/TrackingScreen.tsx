// src/screens/passenger/TrackingScreen.tsx
import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Dimensions,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import Modal from 'react-native-modal';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useRideStore } from '../../stores/rideStore';
import { usePassengerRideSocket } from '../../hooks/useRideSocket';
import { rideService } from '../../services/rideService';
import { paymentService } from '../../services/paymentService';
import { extractApiError } from '../../services/apiClient';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Avatar } from '../../components/common/Avatar';
import { COLORS, SPACING, RADIUS, SHADOWS } from '../../utils/constants';
import { getRideStatusLabel, getRideStatusColor, formatCurrency } from '../../utils/helpers';
import type { RootStackParamList } from '../../types';
import * as Linking from 'expo-linking';

const { height } = Dimensions.get('window');

type Route = RouteProp<RootStackParamList, 'Tracking'>;
type Nav = StackNavigationProp<RootStackParamList>;

const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#0f1724' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6b7fa3' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a0f1e' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1a2235' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a1628' }] },
];

export function TrackingScreen() {
  const route = useRoute<Route>();
  const navigation = useNavigation<Nav>();
  const { rideId } = route.params;
  const mapRef = useRef<MapView>(null);

  const { driverLocation, activeRide, setActiveRide, pendingPaymentRequest, setPendingPaymentRequest } =
    useRideStore();

  usePassengerRideSocket(rideId);

  const { data: ride, refetch } = useQuery({
    queryKey: ['ride', rideId],
    queryFn: () => rideService.getRide(rideId),
    refetchInterval: 8_000,
    onSuccess: setActiveRide,
  });

  const displayRide = activeRide ?? ride;

  // Centre map on driver when location updates
  useEffect(() => {
    if (driverLocation && mapRef.current) {
      mapRef.current.animateToRegion(
        { ...driverLocation, latitudeDelta: 0.01, longitudeDelta: 0.01 },
        500,
      );
    }
  }, [driverLocation]);

  // Initiate PayFast payment mutation
  const initiateMutation = useMutation({
    mutationFn: (paymentId: string) => paymentService.initiatePayment(paymentId),
    onSuccess: async ({ payfastUrl }) => {
      setPendingPaymentRequest(null);
      const supported = await Linking.canOpenURL(payfastUrl);
      if (supported) {
        await Linking.openURL(payfastUrl);
      } else {
        Alert.alert('Error', 'Cannot open payment page. Please try again.');
      }
    },
    onError: (err) => Alert.alert('Payment Error', extractApiError(err)),
  });

  const handlePayNow = () => {
    if (pendingPaymentRequest) {
      initiateMutation.mutate(pendingPaymentRequest.paymentId);
    }
  };

  const mapRegion = driverLocation
    ? { ...driverLocation, latitudeDelta: 0.01, longitudeDelta: 0.01 }
    : displayRide
    ? {
        latitude: displayRide.pickupLatitude,
        longitude: displayRide.pickupLongitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }
    : undefined;

  return (
    <View style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={mapRegion}
        customMapStyle={darkMapStyle}
        showsUserLocation
      >
        {/* Pickup marker */}
        {displayRide && (
          <Marker
            coordinate={{
              latitude: displayRide.pickupLatitude,
              longitude: displayRide.pickupLongitude,
            }}
            title="Pickup"
          >
            <View style={styles.pickupMarker}>
              <Ionicons name="radio-button-on" size={18} color={COLORS.primary} />
            </View>
          </Marker>
        )}

        {/* Drop-off marker */}
        {displayRide && (
          <Marker
            coordinate={{
              latitude: displayRide.dropoffLatitude,
              longitude: displayRide.dropoffLongitude,
            }}
            title="Drop-off"
          >
            <View style={styles.dropoffMarker}>
              <Ionicons name="location" size={18} color={COLORS.secondary} />
            </View>
          </Marker>
        )}

        {/* Live driver marker */}
        {driverLocation && (
          <Marker coordinate={driverLocation} title="Your Driver" anchor={{ x: 0.5, y: 0.5 }}>
            <View style={styles.driverMarker}>
              <Ionicons name="car" size={18} color={COLORS.primary} />
            </View>
          </Marker>
        )}
      </MapView>

      {/* Back button */}
      <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
        <Ionicons name="arrow-back" size={20} color={COLORS.textPrimary} />
      </TouchableOpacity>

      {/* Info panel */}
      {displayRide && (
        <View style={styles.infoPanel}>
          <Card style={styles.statusCard}>
            <View style={styles.statusRow}>
              <View style={styles.statusDot(getRideStatusColor(displayRide.status))} />
              <Text style={styles.statusText}>
                {getRideStatusLabel(displayRide.status)}
              </Text>
            </View>

            {displayRide.driver && (
              <View style={styles.driverRow}>
                <Avatar name={displayRide.driver.fullName} size={44} />
                <View style={styles.driverInfo}>
                  <Text style={styles.driverName}>{displayRide.driver.fullName}</Text>
                  <Text style={styles.driverVehicle}>
                    {(displayRide.driver as any).vehicleColor} {(displayRide.driver as any).vehicleMake}{' '}
                    · {(displayRide.driver as any).licensePlate}
                  </Text>
                </View>
                <TouchableOpacity style={styles.callBtn}>
                  <Ionicons name="call" size={18} color={COLORS.primary} />
                </TouchableOpacity>
              </View>
            )}
          </Card>
        </View>
      )}

      {/* Payment Request Modal */}
      <Modal
        isVisible={!!pendingPaymentRequest}
        backdropOpacity={0.7}
        backdropColor={COLORS.bg}
        animationIn="slideInUp"
        animationOut="slideOutDown"
        style={styles.modal}
        onBackdropPress={() => {}} // prevent dismiss on backdrop tap
      >
        {pendingPaymentRequest && (
          <View style={styles.paymentModal}>
            <View style={styles.paymentHeader}>
              <View style={styles.paymentIconWrap}>
                <Ionicons name="wallet" size={28} color={COLORS.primary} />
              </View>
              <Text style={styles.paymentTitle}>Payment Request</Text>
              <Text style={styles.paymentSubtitle}>
                {pendingPaymentRequest.driverName} has completed your ride
              </Text>
            </View>

            <View style={styles.paymentBreakdown}>
              <View style={styles.paymentRow}>
                <Text style={styles.paymentLabel}>Agreed fare</Text>
                <Text style={styles.paymentValue}>
                  {formatCurrency(pendingPaymentRequest.agreedFare)}
                </Text>
              </View>
              <View style={styles.paymentRow}>
                <Text style={styles.paymentLabel}>Platform fee</Text>
                <Text style={styles.paymentValue}>
                  {formatCurrency(pendingPaymentRequest.platformFee)}
                </Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.paymentRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>
                  {formatCurrency(pendingPaymentRequest.totalAmount)}
                </Text>
              </View>
            </View>

            <Text style={styles.payfastNote}>
              You'll be taken to PayFast to complete payment securely.
            </Text>

            <Button
              label="Pay Now via PayFast"
              onPress={handlePayNow}
              loading={initiateMutation.isPending}
              size="lg"
              style={styles.payBtn}
              icon={<Ionicons name="shield-checkmark" size={18} color={COLORS.textInverse} />}
            />
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  map: { flex: 1 },
  backBtn: {
    position: 'absolute',
    top: 52,
    left: SPACING.md,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bgCard + 'EE',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  pickupMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: 2,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropoffMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: 2,
    borderColor: COLORS.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverMarker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgCard,
    borderWidth: 2,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.md,
  },
  infoPanel: {
    position: 'absolute',
    bottom: SPACING.xl,
    left: SPACING.md,
    right: SPACING.md,
  },
  statusCard: { gap: SPACING.md },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  statusDot: (color: string) => ({
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: color,
  }),
  statusText: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary },
  driverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  driverInfo: { flex: 1 },
  driverName: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  driverVehicle: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary + '20',
    borderWidth: 1,
    borderColor: COLORS.primary + '40',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modal: { justifyContent: 'flex-end', margin: 0 },
  paymentModal: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: SPACING.lg,
  },
  paymentHeader: { alignItems: 'center', gap: SPACING.sm },
  paymentIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.primary + '18',
    borderWidth: 1.5,
    borderColor: COLORS.primary + '40',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textPrimary },
  paymentSubtitle: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center' },
  paymentBreakdown: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  paymentLabel: { fontSize: 14, color: COLORS.textSecondary },
  paymentValue: { fontSize: 14, fontWeight: '600', color: COLORS.textPrimary },
  divider: { height: 1, backgroundColor: COLORS.border },
  totalLabel: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  totalValue: { fontSize: 20, fontWeight: '900', color: COLORS.primary },
  payfastNote: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  payBtn: {},
});
