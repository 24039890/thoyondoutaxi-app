// src/navigation/DriverTabs.tsx
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet } from 'react-native';
import { DriverHomeScreen } from '../screens/driver/DriverHomeScreen';
import { EarningsScreen } from '../screens/driver/EarningsScreen';
import { ProfileScreen } from '../screens/shared/ProfileScreen';
import { COLORS, RADIUS, SHADOWS } from '../utils/constants';
import type { DriverTabParamList } from '../types';

const Tab = createBottomTabNavigator<DriverTabParamList>();

export function DriverTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: COLORS.driver,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIcon: ({ color, size, focused }) => {
          const iconMap: Record<string, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
            DriverHome: { active: 'car', inactive: 'car-outline' },
            Earnings: { active: 'wallet', inactive: 'wallet-outline' },
            Profile: { active: 'person', inactive: 'person-outline' },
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
      <Tab.Screen name="DriverHome" component={DriverHomeScreen} options={{ title: 'Drive' }} />
      <Tab.Screen name="Earnings" component={EarningsScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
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
    backgroundColor: COLORS.driver + '22',
    borderRadius: RADIUS.sm,
    padding: 4,
  },
});
