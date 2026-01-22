import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSizes, spacing } from './styles';

type SectionProps = {
  title: string;
  children: React.ReactNode;
};

export function Section({ title, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: spacing.md,
  },
  title: {
    color: colors.accent,
    fontSize: fontSizes.xs,
    fontWeight: '700',
    marginBottom: spacing.xs,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
});
