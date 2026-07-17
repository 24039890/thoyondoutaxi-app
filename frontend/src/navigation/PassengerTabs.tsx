// src/navigation/PassengerTabs.tsx
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet } from 'react-native';
import { HomeScreen } from '../screens/passenger/HomeScreen';
import { HistoryScreen } from '../screens/shared/HistoryScreen';
import { ProfileScreen } from '../screens/shared/ProfileScreen';
import { COLORS, RADIUS, SHADOWS } from '../utils/constants';
import type { PassengerTabParamList } from '../types';

const Tab = createBottomTabNavigator<PassengerTabParamList>();

export function PassengerTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIcon: ({ color, size, focused }) => {
          const iconMap: Record<string, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
            Home: { active: 'home', inactive: 'home-outline' },
            History: { active: 'time', inactive: 'time-outline' },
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
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Ride' }} />
      <Tab.Screen name="History" component={HistoryScreen} />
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
    backgroundColor: COLORS.primary + '22',
    borderRadius: RADIUS.sm,
    padding: 4,
  },
});
