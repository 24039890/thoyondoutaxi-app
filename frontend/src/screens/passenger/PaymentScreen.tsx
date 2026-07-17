// src/screens/passenger/PaymentScreen.tsx
import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useMutation, useQuery } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { paymentService } from '../../services/paymentService';
import { extractApiError } from '../../services/apiClient';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { COLORS, SPACING, RADIUS, SHADOWS } from '../../utils/constants';
import { formatCurrency } from '../../utils/helpers';
import type { RootStackParamList } from '../../types';

type Route = RouteProp<RootStackParamList, 'Payment'>;
type Nav = StackNavigationProp<RootStackParamList>;

export function PaymentScreen() {
  const route = useRoute<Route>();
  const navigation = useNavigation<Nav>();
  const { paymentId, totalAmount, rideId } = route.params;

  const { data: payment, isLoading } = useQuery({
    queryKey: ['payment', paymentId],
    queryFn: () => paymentService.getPayment(paymentId),
  });

  const initiateMutation = useMutation({
    mutationFn: () => paymentService.initiatePayment(paymentId),
    onSuccess: async ({ payfastUrl }) => {
      const supported = await Linking.canOpenURL(payfastUrl);
      if (supported) {
        await Linking.openURL(payfastUrl);
      } else {
        Alert.alert('Error', 'Cannot open PayFast. Please try on a browser.');
      }
    },
    onError: (err) => Alert.alert('Payment Error', extractApiError(err)),
  });

  const displayPayment = payment;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.closeBtn}>
          <Ionicons name="close" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Complete Payment</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.content}>
        {isLoading ? (
          <ActivityIndicator color={COLORS.primary} size="large" />
        ) : (
          <>
            {/* PayFast badge */}
            <View style={styles.payfastBadge}>
              <Ionicons name="shield-checkmark" size={18} color={COLORS.success} />
              <Text style={styles.payfastBadgeText}>Secured by PayFast</Text>
            </View>

            {/* Amount card */}
            <Card style={styles.amountCard} elevated>
              <Text style={styles.amountLabel}>Total Amount Due</Text>
              <Text style={styles.amountValue}>
                {formatCurrency(displayPayment?.totalAmount ?? totalAmount)}
              </Text>

              {displayPayment && (
                <View style={styles.breakdown}>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Agreed fare</Text>
                    <Text style={styles.breakdownValue}>
                      {formatCurrency(displayPayment.agreedFare)}
                    </Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Platform fee</Text>
                    <Text style={styles.breakdownValue}>
                      {formatCurrency(displayPayment.platformFee)}
                    </Text>
                  </View>
                </View>
              )}
            </Card>

            {/* Info */}
            <View style={styles.infoBox}>
              <Ionicons name="information-circle-outline" size={16} color={COLORS.info} />
              <Text style={styles.infoText}>
                You'll be redirected to PayFast's secure payment page. Once complete, your driver
                will receive their payment instantly.
              </Text>
            </View>

            {/* Payment methods note */}
            <Card style={styles.methodsCard}>
              <Text style={styles.methodsTitle}>Accepted on PayFast</Text>
              <View style={styles.methodsList}>
                {['Instant EFT', 'Credit / Debit Card', 'SnapScan', 'Zapper', 'Mobicred'].map(
                  (m) => (
                    <View key={m} style={styles.methodItem}>
                      <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
                      <Text style={styles.methodText}>{m}</Text>
                    </View>
                  ),
                )}
              </View>
            </Card>
          </>
        )}
      </View>

      {/* Pay button */}
      <View style={styles.footer}>
        <Button
          label="Pay Now"
          size="lg"
          onPress={() => initiateMutation.mutate()}
          loading={initiateMutation.isPending}
          icon={<Ionicons name="card" size={20} color={COLORS.textInverse} />}
          style={styles.payBtn}
        />
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.cancelLink}>
          <Text style={styles.cancelText}>Pay later</Text>
        </TouchableOpacity>
      </View>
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
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: COLORS.textPrimary },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    gap: SPACING.lg,
  },
  payfastBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    alignSelf: 'center',
    backgroundColor: COLORS.success + '18',
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderWidth: 1,
    borderColor: COLORS.success + '33',
  },
  payfastBadgeText: { fontSize: 12, fontWeight: '600', color: COLORS.success },
  amountCard: { alignItems: 'center', gap: SPACING.md },
  amountLabel: { fontSize: 13, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 1 },
  amountValue: { fontSize: 44, fontWeight: '900', color: COLORS.primary, letterSpacing: -1 },
  breakdown: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between' },
  breakdownLabel: { fontSize: 13, color: COLORS.textMuted },
  breakdownValue: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  infoBox: {
    flexDirection: 'row',
    gap: SPACING.sm,
    padding: SPACING.md,
    backgroundColor: COLORS.info + '14',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.info + '30',
  },
  infoText: { fontSize: 12, color: COLORS.info, flex: 1, lineHeight: 18 },
  methodsCard: { gap: SPACING.md },
  methodsTitle: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 1 },
  methodsList: { gap: SPACING.xs },
  methodItem: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  methodText: { fontSize: 13, color: COLORS.textSecondary },
  footer: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xl,
    gap: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  payBtn: { ...SHADOWS.lg },
  cancelLink: { alignItems: 'center', paddingVertical: SPACING.sm },
  cancelText: { fontSize: 13, color: COLORS.textMuted },
});
