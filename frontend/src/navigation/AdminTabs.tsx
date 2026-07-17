// src/navigation/AdminTabs.tsx
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet } from 'react-native';
import { AdminDashboardScreen } from '../screens/admin/AdminDashboardScreen';
import { DriverApprovalScreen } from '../screens/admin/DriverApprovalScreen';
import { RideMonitorScreen } from '../screens/admin/RideMonitorScreen';
import { COLORS, RADIUS, SHADOWS } from '../utils/constants';
import type { AdminTabParamList } from '../types';

const Tab = createBottomTabNavigator<AdminTabParamList>();

export function AdminTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: COLORS.admin,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIcon: ({ color, size, focused }) => {
          const iconMap: Record<string, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
            Dashboard: { active: 'grid', inactive: 'grid-outline' },
            DriverApproval: { active: 'shield-checkmark', inactive: 'shield-checkmark-outline' },
            RideMonitor: { active: 'map', inactive: 'map-outline' },
          };
          const icons = iconMap[route.name];
          return (
            <View style={focused ? styles.activeIconWrap : undefined}>
              <Ionicons
                name={focused ? icons.active : icons.inactive}
                size={focused ? size + 1 : size}
                color={color}
              />
            </View>
          );
        },
      })}
    >
      <Tab.Screen name="Dashboard" component={AdminDashboardScreen} />
      <Tab.Screen name="DriverApproval" component={DriverApprovalScreen} options={{ title: 'Approvals' }} />
      <Tab.Screen name="RideMonitor" component={RideMonitorScreen} options={{ title: 'Monitor' }} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: COLORS.bgCard,
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    height: 64,
    paddingBottom: 8,
    paddingTop: 8,
    ...SHADOWS.sm,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  activeIconWrap: {
    backgroundColor: COLORS.admin + '22',
    borderRadius: RADIUS.sm,
    padding: 4,
  },
});
