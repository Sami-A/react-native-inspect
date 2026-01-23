import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { LogEntry } from '../types';
import { DataBlock } from './DataBlock';
import { Section } from './Section';
import { colors, fontSizes, radii, spacing } from './styles';

type LogListProps = {
  entries: LogEntry[];
};

type ExpandedState = Record<string, boolean>;

export function LogList({ entries }: LogListProps) {
  const [expanded, setExpanded] = useState<ExpandedState>({});

  const toggleExpanded = useCallback((id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  return (
    <FlatList
      data={entries}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.listContent}
      ListEmptyComponent={
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No logs yet.</Text>
        </View>
      }
      renderItem={({ item }) => {
        const isExpanded = Boolean(expanded[item.id]);
        const levelColor = getLevelColor(item.level);

        return (
          <View style={styles.card}>
            <Pressable onPress={() => toggleExpanded(item.id)}>
              <View style={styles.rowTop}>
                <View style={[styles.levelBadge, { backgroundColor: levelColor }]}>
                  <Text style={styles.levelText}>{item.level.toUpperCase()}</Text>
                </View>
                <Text style={styles.message} numberOfLines={1}>
                  {item.message}
                </Text>
              </View>
              <Text style={styles.timestamp}>{formatTimestamp(item.timestamp)}</Text>
            </Pressable>
            {isExpanded ? (
              <View style={styles.details}>
                <Section title="Data">
                  <DataBlock value={item.data} />
                </Section>
              </View>
            ) : null}
          </View>
        );
      }}
    />
  );
}

function formatTimestamp(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString();
  } catch {
    return '';
  }
}

function getLevelColor(level: LogEntry['level']): string {
  switch (level) {
    case 'error':
      return colors.danger;
    case 'warn':
      return colors.warning;
    default:
      return colors.accentStrong;
  }
}

const styles = StyleSheet.create({
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  emptyText: {
    color: colors.muted,
    fontSize: fontSizes.md,
  },
  card: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  levelBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginRight: spacing.sm,
  },
  levelText: {
    color: colors.background,
    fontSize: fontSizes.xs,
    fontWeight: '700',
  },
  message: {
    flex: 1,
    color: colors.text,
    fontSize: fontSizes.md,
    fontWeight: '600',
    marginRight: spacing.sm,
  },
  timestamp: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    marginTop: spacing.xs,
  },
  details: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
});
