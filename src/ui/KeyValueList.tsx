import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSizes, radii, spacing } from './styles';

type KeyValueListProps = {
  entries?: Record<string, string>;
};

export function KeyValueList({ entries }: KeyValueListProps) {
  if (!entries || Object.keys(entries).length === 0) {
    return <Text style={styles.emptyText}>No data captured.</Text>;
  }

  return (
    <View style={styles.container}>
      {Object.entries(entries).map(([key, value]) => (
        <View key={key} style={styles.row}>
          <Text style={styles.key}>{key}</Text>
          <Text selectable style={styles.value}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    padding: spacing.sm,
  },
  row: {
    marginBottom: spacing.sm,
  },
  key: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  value: {
    color: colors.text,
    fontSize: fontSizes.sm,
  },
  emptyText: {
    color: colors.muted,
    fontSize: fontSizes.sm,
  },
});
