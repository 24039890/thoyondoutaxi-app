// src/navigation/index.tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { useAuthStore } from '../stores/authStore';
import { PassengerTabs } from './PassengerTabs';
import { DriverTabs } from './DriverTabs';
import { AdminTabs } from './AdminTabs';
import { AuthStack } from './AuthStack';
import { SplashScreen as SplashView } from '../screens/shared/SplashScreen';
import { TrackingScreen } from '../screens/passenger/TrackingScreen';
import { PaymentScreen } from '../screens/passenger/PaymentScreen';
import type { RootStackParamList } from '../types';

const Stack = createStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { isAuthenticated, isLoading, user } = useAuthStore();

  if (isLoading) {
    return <SplashView />;
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false, animationEnabled: true }}>
        {!isAuthenticated ? (
          <Stack.Screen name="Auth" component={AuthStack} />
        ) : user?.role === 'admin' ? (
          <>
            <Stack.Screen name="AdminTabs" component={AdminTabs} />
          </>
        ) : user?.role === 'driver' ? (
          <>
            <Stack.Screen name="DriverTabs" component={DriverTabs} />
          </>
        ) : (
          <>
            <Stack.Screen name="PassengerTabs" component={PassengerTabs} />
            <Stack.Screen
              name="Tracking"
              component={TrackingScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen
              name="Payment"
              component={PaymentScreen}
              options={{ presentation: 'modal' }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
