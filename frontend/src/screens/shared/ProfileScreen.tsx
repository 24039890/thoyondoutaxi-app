// src/screens/shared/ProfileScreen.tsx
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { Card } from '../../components/common/Card';
import { Avatar } from '../../components/common/Avatar';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import { formatSAPhone, getDriverStatusColor, capitalize } from '../../utils/helpers';

interface MenuItemProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress?: () => void;
  color?: string;
  showChevron?: boolean;
}

function MenuItem({ icon, label, value, onPress, color = COLORS.textSecondary, showChevron = true }: MenuItemProps) {
  const content = (
    <View style={styles.menuItem}>
      <View style={[styles.menuIconWrap, { backgroundColor: color + '18' }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={styles.menuItemContent}>
        <Text style={styles.menuLabel}>{label}</Text>
        {value && <Text style={styles.menuValue}>{value}</Text>}
      </View>
      {showChevron && onPress && (
        <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
      )}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}

export function ProfileScreen() {
  const { user, logout, isLoading } = useAuthStore();

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  };

  const driverInfo = user as any;
  const isDriver = user?.role === 'driver';
  const roleColor = user?.role === 'admin' ? COLORS.admin : user?.role === 'driver' ? COLORS.driver : COLORS.passenger;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Profile</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* User card */}
        <Card elevated style={styles.userCard}>
          <Avatar name={user?.fullName ?? ''} size={72} color={roleColor} />
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{user?.fullName}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
            <View style={styles.badgeRow}>
              <Badge label={capitalize(user?.role ?? '')} color={roleColor} />
              {isDriver && driverInfo?.driverStatus && (
                <Badge
                  label={capitalize(driverInfo.driverStatus)}
                  color={getDriverStatusColor(driverInfo.driverStatus)}
                />
              )}
            </View>
          </View>
        </Card>

        {/* Personal info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Personal Info</Text>
          <Card>
            <MenuItem
              icon="person-outline"
              label="Full Name"
              value={user?.fullName}
              color={COLORS.info}
              showChevron={false}
            />
            <View style={styles.divider} />
            <MenuItem
              icon="mail-outline"
              label="Email"
              value={user?.email}
              color={COLORS.info}
              showChevron={false}
            />
            <View style={styles.divider} />
            <MenuItem
              icon="call-outline"
              label="Phone"
              value={user?.phone ? formatSAPhone(user.phone) : '—'}
              color={COLORS.info}
              showChevron={false}
            />
          </Card>
        </View>

        {/* Driver vehicle info */}
        {isDriver && driverInfo?.vehicleMake && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Vehicle</Text>
            <Card>
              <MenuItem
                icon="car-outline"
                label="Make & Model"
                value={`${driverInfo.vehicleYear} ${driverInfo.vehicleMake} ${driverInfo.vehicleModel}`}
                color={COLORS.driver}
                showChevron={false}
              />
              <View style={styles.divider} />
              <MenuItem
                icon="color-palette-outline"
                label="Colour"
                value={driverInfo.vehicleColor}
                color={COLORS.driver}
                showChevron={false}
              />
              <View style={styles.divider} />
              <MenuItem
                icon="document-text-outline"
                label="Licence Plate"
                value={driverInfo.licensePlate}
                color={COLORS.driver}
                showChevron={false}
              />
            </Card>
          </View>
        )}

        {/* App info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App</Text>
          <Card>
            <MenuItem
              icon="information-circle-outline"
              label="Version"
              value="1.0.0"
              color={COLORS.textMuted}
              showChevron={false}
            />
            <View style={styles.divider} />
            <MenuItem
              icon="school-outline"
              label="Campus"
              value="UNIVEN · Thohoyandou"
              color={COLORS.textMuted}
              showChevron={false}
            />
          </Card>
        </View>

        {/* Sign out */}
        <Button
          label="Sign Out"
          variant="danger"
          size="lg"
          onPress={handleLogout}
          loading={isLoading}
          style={styles.signOutBtn}
          icon={<Ionicons name="log-out-outline" size={20} color={COLORS.white} />}
        />

        <Text style={styles.footer}>CampusRide · UNIVEN · Thohoyandou, Limpopo</Text>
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
  scrollContent: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  userCard: {
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xl,
  },
  userInfo: { alignItems: 'center', gap: SPACING.sm },
  userName: { fontSize: 20, fontWeight: '800', color: COLORS.textPrimary },
  userEmail: { fontSize: 13, color: COLORS.textMuted },
  badgeRow: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap', justifyContent: 'center' },
  section: { gap: SPACING.sm },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    paddingHorizontal: SPACING.xs,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemContent: { flex: 1 },
  menuLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  menuValue: { fontSize: 13, color: COLORS.textPrimary, marginTop: 2 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.xs },
  signOutBtn: { marginTop: SPACING.md },
  footer: {
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
});
