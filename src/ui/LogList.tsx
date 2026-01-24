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
        const badgeTone = getBadgeTone(levelColor);

        return (
          <View style={styles.card}>
            <Pressable onPress={() => toggleExpanded(item.id)}>
              <View style={styles.rowTop}>
                <View style={[styles.levelBadge, badgeTone]}>
                  <Text style={[styles.levelText, { color: levelColor }]}>
                    {item.level.toUpperCase()}
                  </Text>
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

function getBadgeTone(color: string): { backgroundColor: string; borderColor: string } {
  return {
    backgroundColor: colorWithAlpha(color, 0.16),
    borderColor: colorWithAlpha(color, 0.6),
  };
}

function colorWithAlpha(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) {
    return hex;
  }

  const red = parseInt(normalized.slice(0, 2), 16);
  const green = parseInt(normalized.slice(2, 4), 16);
  const blue = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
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
    borderWidth: 1,
  },
  levelText: {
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
