// src/screens/passenger/HomeScreen.tsx
import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Dimensions,
  ScrollView,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { useRideStore } from '../../stores/rideStore';
import { useLocation } from '../../hooks/useLocation';
import { usePassengerRideSocket } from '../../hooks/useRideSocket';
import { rideService } from '../../services/rideService';
import { extractApiError } from '../../services/apiClient';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import {
  COLORS,
  SPACING,
  RADIUS,
  DEFAULT_REGION,
  SHADOWS,
} from '../../utils/constants';
import {
  getRideStatusColor,
  getRideStatusLabel,
  formatDistance,
} from '../../utils/helpers';
import type { RootStackParamList } from '../../types';

const { height } = Dimensions.get('window');

type Nav = StackNavigationProp<RootStackParamList>;

export function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const { user } = useAuthStore();
  const { activeRide, nearbyDrivers, setActiveRide, setNearbyDrivers, userLocation } =
    useRideStore();
  const { location, hasPermission } = useLocation();
  const mapRef = useRef<MapView>(null);

  const [pickupAddress, setPickupAddress] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [showRidePanel, setShowRidePanel] = useState(false);

  // Subscribe to ride socket events
  usePassengerRideSocket(activeRide?.id ?? null);

  // Fetch nearby drivers
  useQuery({
    queryKey: ['nearby-drivers', location?.latitude, location?.longitude],
    queryFn: () =>
      rideService.getNearbyDrivers(
        location!.latitude,
        location!.longitude,
      ),
    enabled: !!location && !activeRide,
    refetchInterval: 10_000,
    onSuccess: setNearbyDrivers,
  });

  // Request ride mutation
  const requestRideMutation = useMutation({
    mutationFn: rideService.requestRide,
    onSuccess: (ride) => {
      setActiveRide(ride);
      setShowRidePanel(false);
    },
    onError: (err) => Alert.alert('Request Failed', extractApiError(err)),
  });

  // Cancel ride mutation
  const cancelRideMutation = useMutation({
    mutationFn: (rideId: string) => rideService.cancelRide(rideId),
    onSuccess: () => setActiveRide(null),
    onError: (err) => Alert.alert('Error', extractApiError(err)),
  });

  const handleRequestRide = useCallback(() => {
    if (!pickupAddress.trim() || !dropoffAddress.trim()) {
      Alert.alert('Missing Info', 'Please enter both pickup and drop-off locations.');
      return;
    }
    if (!location) {
      Alert.alert('Location Error', 'Unable to get your current location.');
      return;
    }

    requestRideMutation.mutate({
      pickupAddress: pickupAddress.trim(),
      dropoffAddress: dropoffAddress.trim(),
      pickupLatitude: location.latitude,
      pickupLongitude: location.longitude,
      // For demo, drop-off uses slightly offset coords
      dropoffLatitude: location.latitude + 0.01,
      dropoffLongitude: location.longitude + 0.01,
    });
  }, [pickupAddress, dropoffAddress, location]);

  const handleCancelRide = () => {
    Alert.alert('Cancel Ride', 'Are you sure you want to cancel?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, Cancel',
        style: 'destructive',
        onPress: () => activeRide && cancelRideMutation.mutate(activeRide.id),
      },
    ]);
  };

  const region = location
    ? {
        latitude: location.latitude,
        longitude: location.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }
    : DEFAULT_REGION;

  return (
    <View style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={region}
        showsUserLocation
        showsMyLocationButton={false}
        customMapStyle={darkMapStyle}
      >
        {/* Nearby driver markers */}
        {nearbyDrivers.map((driver) => (
          <Marker
            key={driver.driverId}
            coordinate={{ latitude: driver.latitude, longitude: driver.longitude }}
            title={driver.fullName}
            description={`${driver.vehicleColor} ${driver.vehicleMake} · ${formatDistance(driver.distanceKm)}`}
          >
            <View style={styles.driverMarker}>
              <Ionicons name="car" size={16} color={COLORS.primary} />
            </View>
          </Marker>
        ))}
      </MapView>

      {/* Top greeting bar */}
      <View style={styles.topBar}>
        <View style={styles.greetingWrap}>
          <Text style={styles.greeting}>
            Hey, {user?.fullName?.split(' ')[0]} 👋
          </Text>
          <Text style={styles.subGreeting}>
            {nearbyDrivers.length} driver{nearbyDrivers.length !== 1 ? 's' : ''} nearby
          </Text>
        </View>
        <TouchableOpacity style={styles.locationBtn} onPress={() => {
          if (location) {
            mapRef.current?.animateToRegion({ ...location, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 400);
          }
        }}>
          <Ionicons name="locate" size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      {/* Active ride card */}
      {activeRide ? (
        <View style={styles.bottomPanel}>
          <Card style={styles.activeRideCard}>
            <View style={styles.activeRideHeader}>
              <Text style={styles.activeRideTitle}>Your Ride</Text>
              <Badge
                label={getRideStatusLabel(activeRide.status)}
                color={getRideStatusColor(activeRide.status)}
              />
            </View>

            <View style={styles.routeRow}>
              <View style={styles.routeDot(COLORS.primary)} />
              <Text style={styles.addressText} numberOfLines={1}>
                {activeRide.pickupAddress}
              </Text>
            </View>
            <View style={styles.routeConnector} />
            <View style={styles.routeRow}>
              <View style={styles.routeDot(COLORS.secondary)} />
              <Text style={styles.addressText} numberOfLines={1}>
                {activeRide.dropoffAddress}
              </Text>
            </View>

            <View style={styles.activeRideActions}>
              {(activeRide.status === 'completed') ? (
                <Button
                  label="View Details"
                  variant="outline"
                  size="sm"
                  onPress={() => navigation.navigate('Tracking', { rideId: activeRide.id })}
                  style={styles.flex}
                />
              ) : (
                <>
                  <Button
                    label="Track"
                    size="sm"
                    onPress={() => navigation.navigate('Tracking', { rideId: activeRide.id })}
                    style={styles.flex}
                  />
                  {activeRide.status === 'requested' && (
                    <Button
                      label="Cancel"
                      variant="danger"
                      size="sm"
                      loading={cancelRideMutation.isPending}
                      onPress={handleCancelRide}
                      style={styles.flex}
                    />
                  )}
                </>
              )}
            </View>
          </Card>
        </View>
      ) : showRidePanel ? (
        /* Ride request panel */
        <View style={styles.bottomPanel}>
          <Card style={styles.requestPanel}>
            <View style={styles.requestHeader}>
              <Text style={styles.requestTitle}>Request a Ride</Text>
              <TouchableOpacity onPress={() => setShowRidePanel(false)}>
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={styles.addressInput}>
              <View style={styles.addressDots}>
                <View style={styles.dot(COLORS.primary)} />
                <View style={styles.dotLine} />
                <View style={styles.dot(COLORS.secondary)} />
              </View>
              <View style={styles.addressFields}>
                <TextInput
                  style={styles.addressField}
                  placeholder="Pickup location"
                  placeholderTextColor={COLORS.textMuted}
                  value={pickupAddress}
                  onChangeText={setPickupAddress}
                />
                <View style={styles.fieldDivider} />
                <TextInput
                  style={styles.addressField}
                  placeholder="Drop-off location"
                  placeholderTextColor={COLORS.textMuted}
                  value={dropoffAddress}
                  onChangeText={setDropoffAddress}
                />
              </View>
            </View>

            <Button
              label="Find Driver"
              onPress={handleRequestRide}
              loading={requestRideMutation.isPending}
              size="lg"
              style={{ marginTop: SPACING.md }}
            />
          </Card>
        </View>
      ) : (
        /* Request button */
        <View style={styles.bottomPanel}>
          <Button
            label="Request a Ride"
            size="lg"
            onPress={() => setShowRidePanel(true)}
            style={styles.requestBtn}
            icon={<Ionicons name="car" size={20} color={COLORS.textInverse} />}
          />
        </View>
      )}
    </View>
  );
}

const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#0f1724' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6b7fa3' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a0f1e' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1a2235' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#0d1526' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a1628' }] },
];

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  map: { flex: 1 },
  topBar: {
    position: 'absolute',
    top: 52,
    left: SPACING.md,
    right: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgCard + 'EE',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.md,
  },
  greetingWrap: { gap: 2 },
  greeting: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  subGreeting: { fontSize: 12, color: COLORS.textMuted },
  locationBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  driverMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: 2,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  bottomPanel: {
    position: 'absolute',
    bottom: SPACING.xl,
    left: SPACING.md,
    right: SPACING.md,
  },
  requestBtn: { ...SHADOWS.lg },
  requestPanel: { gap: SPACING.md },
  requestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  requestTitle: { fontSize: 17, fontWeight: '700', color: COLORS.textPrimary },
  addressInput: {
    flexDirection: 'row',
    gap: SPACING.md,
    backgroundColor: COLORS.bgInput,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  addressDots: { alignItems: 'center', paddingTop: 4, gap: 4 },
  dot: (color: string) => ({
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: color,
  }),
  dotLine: {
    width: 2,
    flex: 1,
    backgroundColor: COLORS.border,
    marginVertical: 4,
    minHeight: 20,
  },
  addressFields: { flex: 1, gap: SPACING.sm },
  addressField: { fontSize: 14, color: COLORS.textPrimary },
  fieldDivider: { height: 1, backgroundColor: COLORS.border },
  activeRideCard: { gap: SPACING.md },
  activeRideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeRideTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  routeDot: (color: string) => ({
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: color,
  }),
  routeConnector: {
    width: 2,
    height: 16,
    backgroundColor: COLORS.border,
    marginLeft: 4,
    marginVertical: 2,
  },
  addressText: { fontSize: 13, color: COLORS.textSecondary, flex: 1 },
  activeRideActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  flex: { flex: 1 },
});
