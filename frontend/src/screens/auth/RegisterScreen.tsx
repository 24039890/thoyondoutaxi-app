// src/screens/auth/RegisterScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { COLORS, SPACING, RADIUS } from '../../utils/constants';
import { extractApiError } from '../../services/apiClient';
import type { AuthStackParamList, UserRole } from '../../types';

const baseSchema = {
  fullName: yup.string().required('Full name is required').min(3, 'At least 3 characters'),
  email: yup
    .string()
    .required('Email is required')
    .email('Enter a valid email')
    .test('univen-email', 'Must be a @univen.ac.za email', (v) =>
      v ? v.toLowerCase().endsWith('@univen.ac.za') : false,
    ),
  phone: yup
    .string()
    .required('Phone is required')
    .matches(/^(\+27|0)[0-9]{9}$/, 'Enter a valid SA phone number'),
  password: yup.string().required('Password is required').min(8, 'Min 8 characters'),
  confirmPassword: yup
    .string()
    .required('Please confirm your password')
    .oneOf([yup.ref('password')], 'Passwords do not match'),
};

const driverSchema = yup.object({
  ...baseSchema,
  vehicleMake: yup.string().required('Vehicle make is required'),
  vehicleModel: yup.string().required('Vehicle model is required'),
  vehicleColor: yup.string().required('Vehicle colour is required'),
  vehicleYear: yup
    .number()
    .required('Vehicle year is required')
    .min(2000, 'Year must be 2000 or later')
    .max(new Date().getFullYear(), 'Invalid year'),
  licensePlate: yup.string().required('Licence plate is required').uppercase(),
  idNumber: yup
    .string()
    .required('ID number is required')
    .matches(/^\d{13}$/, 'SA ID must be 13 digits'),
  licenseNumber: yup.string().required('Driver\'s licence number is required'),
});

const passengerSchema = yup.object(baseSchema);

type PassengerData = yup.InferType<typeof passengerSchema>;
type DriverData = yup.InferType<typeof driverSchema>;
type Nav = StackNavigationProp<AuthStackParamList, 'Register'>;

export function RegisterScreen() {
  const navigation = useNavigation<Nav>();
  const { register: registerUser, isLoading } = useAuthStore();
  const [role, setRole] = useState<UserRole>('passenger');

  const isDriver = role === 'driver';
  const schema = isDriver ? driverSchema : passengerSchema;

  const {
    control,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm({ resolver: yupResolver(schema) });

  const onRoleChange = (r: UserRole) => {
    setRole(r);
    reset();
  };

  const onSubmit = async (data: PassengerData | DriverData) => {
    try {
      await registerUser({ ...data, role } as any);
    } catch (err) {
      Alert.alert('Registration Failed', extractApiError(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Back + Title */}
        <View style={styles.topRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>Create Account</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Role Selector */}
        <View style={styles.roleContainer}>
          <Text style={styles.sectionLabel}>I am a…</Text>
          <View style={styles.roleRow}>
            {(['passenger', 'driver'] as UserRole[]).map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.roleBtn, role === r && styles.roleBtnActive(r)]}
                onPress={() => onRoleChange(r)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={r === 'passenger' ? 'person' : 'car'}
                  size={20}
                  color={role === r ? (r === 'driver' ? COLORS.driver : COLORS.passenger) : COLORS.textMuted}
                />
                <Text style={[styles.roleBtnText, role === r && styles.roleBtnTextActive(r)]}>
                  {r === 'passenger' ? 'Passenger' : 'Driver'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Base Fields */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Personal Info</Text>

          <Controller
            control={control}
            name="fullName"
            render={({ field: { onChange, value, onBlur } }) => (
              <Input
                label="Full Name"
                placeholder="Tebogo Mudau"
                value={value as string}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.fullName?.message}
                leftIcon="person-outline"
                autoCapitalize="words"
              />
            )}
          />

          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, value, onBlur } }) => (
              <Input
                label="University Email"
                placeholder="you@univen.ac.za"
                value={value as string}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
                leftIcon="mail-outline"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}
          />

          <Controller
            control={control}
            name="phone"
            render={({ field: { onChange, value, onBlur } }) => (
              <Input
                label="Phone Number"
                placeholder="0712345678"
                value={value as string}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.phone?.message}
                leftIcon="call-outline"
                keyboardType="phone-pad"
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, value, onBlur } }) => (
              <Input
                label="Password"
                placeholder="Min 8 characters"
                value={value as string}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.password?.message}
                leftIcon="lock-closed-outline"
                isPassword
              />
            )}
          />

          <Controller
            control={control}
            name="confirmPassword"
            render={({ field: { onChange, value, onBlur } }) => (
              <Input
                label="Confirm Password"
                placeholder="Repeat your password"
                value={value as string}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.confirmPassword?.message}
                leftIcon="lock-closed-outline"
                isPassword
              />
            )}
          />
        </View>

        {/* Driver-only Fields */}
        {isDriver && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Vehicle & Licence</Text>

            <Controller
              control={control}
              name="vehicleMake"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Vehicle Make"
                  placeholder="Toyota"
                  value={value as string}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={(errors as any).vehicleMake?.message}
                  leftIcon="car-outline"
                />
              )}
            />
            <Controller
              control={control}
              name="vehicleModel"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Vehicle Model"
                  placeholder="Corolla"
                  value={value as string}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={(errors as any).vehicleModel?.message}
                  leftIcon="car-sport-outline"
                />
              )}
            />
            <Controller
              control={control}
              name="vehicleColor"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Vehicle Colour"
                  placeholder="White"
                  value={value as string}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={(errors as any).vehicleColor?.message}
                  leftIcon="color-palette-outline"
                />
              )}
            />
            <Controller
              control={control}
              name="vehicleYear"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Vehicle Year"
                  placeholder="2019"
                  value={value?.toString() ?? ''}
                  onChangeText={(t) => onChange(parseInt(t, 10) || undefined)}
                  onBlur={onBlur}
                  error={(errors as any).vehicleYear?.message}
                  leftIcon="calendar-outline"
                  keyboardType="number-pad"
                />
              )}
            />
            <Controller
              control={control}
              name="licensePlate"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Licence Plate"
                  placeholder="ABC 123 LP"
                  value={value as string}
                  onChangeText={(t) => onChange(t.toUpperCase())}
                  onBlur={onBlur}
                  error={(errors as any).licensePlate?.message}
                  leftIcon="document-text-outline"
                  autoCapitalize="characters"
                />
              )}
            />
            <Controller
              control={control}
              name="idNumber"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="SA ID Number"
                  placeholder="13-digit ID number"
                  value={value as string}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={(errors as any).idNumber?.message}
                  leftIcon="id-card-outline"
                  keyboardType="number-pad"
                  maxLength={13}
                />
              )}
            />
            <Controller
              control={control}
              name="licenseNumber"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Driver's Licence Number"
                  placeholder="Licence number"
                  value={value as string}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={(errors as any).licenseNumber?.message}
                  leftIcon="ribbon-outline"
                />
              )}
            />

            <View style={styles.driverNote}>
              <Ionicons name="time-outline" size={14} color={COLORS.warning} />
              <Text style={styles.driverNoteText}>
                Driver accounts require admin approval before you can go online.
              </Text>
            </View>
          </View>
        )}

        <Button
          label={isDriver ? 'Apply as Driver' : 'Create Account'}
          onPress={handleSubmit(onSubmit as any)}
          loading={isLoading}
          size="lg"
          style={styles.submitBtn}
          variant={isDriver ? 'secondary' : 'primary'}
        />

        <TouchableOpacity
          style={styles.loginLink}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.loginLinkText}>Already have an account? Sign in</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.xxl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xl,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  roleContainer: {
    marginBottom: SPACING.lg,
  },
  roleRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  roleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
  },
  roleBtnActive: (r: UserRole) => ({
    borderColor: r === 'driver' ? COLORS.driver : COLORS.passenger,
    backgroundColor: (r === 'driver' ? COLORS.driver : COLORS.passenger) + '14',
  }),
  roleBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  roleBtnTextActive: (r: UserRole) => ({
    color: r === 'driver' ? COLORS.driver : COLORS.passenger,
  }),
  section: {
    marginBottom: SPACING.lg,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: SPACING.md,
  },
  driverNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs,
    padding: SPACING.md,
    backgroundColor: COLORS.warning + '14',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.warning + '33',
    marginTop: SPACING.sm,
  },
  driverNoteText: {
    fontSize: 12,
    color: COLORS.warning,
    flex: 1,
    lineHeight: 18,
  },
  submitBtn: {
    marginBottom: SPACING.md,
  },
  loginLink: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
  },
  loginLinkText: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
});
