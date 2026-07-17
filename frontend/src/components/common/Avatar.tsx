// src/components/common/Avatar.tsx
import React from 'react';
import { View, Text, Image, StyleSheet, ViewStyle } from 'react-native';
import { COLORS, RADIUS } from '../../utils/constants';
import { initials } from '../../utils/helpers';

interface AvatarProps {
  name: string;
  uri?: string;
  size?: number;
  color?: string;
  style?: ViewStyle;
}

export function Avatar({ name, uri, size = 40, color = COLORS.primary, style }: AvatarProps) {
  const fontSize = size * 0.36;

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[styles.image, { width: size, height: size, borderRadius: size / 2 }, style]}
      />
    );
  }

  return (
    <View
      style={[
        styles.placeholder,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color + '22',
          borderColor: color + '55',
        },
        style,
      ]}
    >
      <Text style={[styles.initials, { fontSize, color }]}>{initials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    resizeMode: 'cover',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  initials: {
    fontWeight: '700',
  },
});
