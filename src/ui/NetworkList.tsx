import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { NetworkEntry } from '../types';
import { DataBlock } from './DataBlock';
import { KeyValueList } from './KeyValueList';
import { Section } from './Section';
import { colors, fontSizes, radii, spacing } from './styles';

type NetworkListProps = {
  entries: NetworkEntry[];
  onShareEntry?: (entry: NetworkEntry) => void;
};

type ExpandedState = Record<string, boolean>;
type DetailTab = 'request' | 'response' | 'headers';
type DetailTabState = Record<string, DetailTab>;

export function NetworkList({ entries, onShareEntry }: NetworkListProps) {
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [detailTabs, setDetailTabs] = useState<DetailTabState>({});

  const toggleExpanded = useCallback((id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const setDetailTab = useCallback((id: string, tab: DetailTab) => {
    setDetailTabs((prev) => ({ ...prev, [id]: tab }));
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
          <Text style={styles.emptyText}>No network requests yet.</Text>
        </View>
      }
      renderItem={({ item }) => {
        const isExpanded = Boolean(expanded[item.id]);
        const isPending = Boolean(item.pending);
        const statusLabel = isPending
          ? 'PENDING'
          : item.status
            ? String(item.status)
            : item.error
              ? 'ERR'
              : '--';
        const statusColor = isPending ? colors.muted : getStatusColor(item.status, item.error);
        const badgeTone = getBadgeTone(statusColor);
        const activeTab = detailTabs[item.id] ?? getDefaultTab(item);

        return (
          <View style={styles.card}>
            <Pressable onPress={() => toggleExpanded(item.id)}>
              <View style={styles.rowTop}>
                <View style={[styles.statusBadge, badgeTone]}>
                  <Text style={[styles.statusText, { color: statusColor }]}>
                    {statusLabel}
                  </Text>
                </View>
                <Text style={styles.method}>{item.method.toUpperCase()}</Text>
                <View style={styles.rowMeta}>
                  {onShareEntry ? (
                    <Pressable
                      onPress={(event) => {
                        event.stopPropagation?.();
                        onShareEntry(item);
                      }}
                      style={styles.rowShareButton}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Share network entry"
                    >
                      <RowShareIcon />
                    </Pressable>
                  ) : null}
                  <Text style={styles.duration}>{formatDuration(item.duration, isPending)}</Text>
                </View>
              </View>
              <Text style={styles.url} numberOfLines={1}>
                {item.url}
              </Text>
              <Text style={styles.timestamp}>{formatTimestamp(item.timestamp)}</Text>
            </Pressable>
            {isExpanded ? (
              <View style={styles.details}>
                <View style={styles.detailTabs}>
                  {DETAIL_TABS.map((tab) => {
                    const isActive = activeTab === tab.key;
                    return (
                      <Pressable
                        key={tab.key}
                        onPress={() => setDetailTab(item.id, tab.key)}
                        style={[styles.detailTab, isActive && styles.detailTabActive]}
                      >
                        <Text style={[styles.detailTabText, isActive && styles.detailTabTextActive]}>
                          {tab.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {activeTab === 'request' ? (
                  <View>
                    <Section title="Request Headers">
                      <KeyValueList entries={item.requestHeaders} />
                    </Section>
                    <Section title="Request Body">
                      <DataBlock value={item.requestBody} />
                    </Section>
                  </View>
                ) : null}
                {activeTab === 'response' ? (
                  <View>
                    <Section title="Response">
                      <View style={styles.responseMeta}>
                        <View style={[styles.statusBadge, badgeTone]}>
                          <Text style={[styles.statusText, { color: statusColor }]}>
                            {statusLabel}
                          </Text>
                        </View>
                        <Text style={styles.metaText}>
                          Duration {formatDuration(item.duration, isPending)}
                        </Text>
                      </View>
                    </Section>
                    <Section title="Response Body">
                      <DataBlock value={item.responseBody} layout="scroll" />
                    </Section>
                    {item.error ? (
                      <Section title="Error">
                        <DataBlock value={item.error} />
                      </Section>
                    ) : null}
                  </View>
                ) : null}
                {activeTab === 'headers' ? (
                  <View>
                    <Section title="Request URL">
                      <DataBlock value={item.url} />
                    </Section>
                    <Section title="Request Headers">
                      <KeyValueList entries={item.requestHeaders} />
                    </Section>
                    <Section title="Response Headers">
                      <KeyValueList entries={item.responseHeaders} />
                    </Section>
                  </View>
                ) : null}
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

function getStatusColor(status?: number, error?: string): string {
  if (error) {
    return colors.danger;
  }

  if (!status) {
    return colors.muted;
  }

  if (status >= 200 && status < 300) {
    return colors.success;
  }

  if (status >= 400 && status < 500) {
    return colors.warning;
  }

  if (status >= 500) {
    return colors.danger;
  }

  return colors.muted;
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

function formatDuration(durationMs: number, isPending = false): string {
  if (isPending) {
    return '--';
  }

  if (!Number.isFinite(durationMs)) {
    return '--';
  }

  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }

  const seconds = durationMs / 1000;
  return `${seconds.toFixed(1)}s`;
}

function RowShareIcon() {
  return (
    <View style={styles.rowShareIcon}>
      <View style={styles.rowShareBox} />
      <View style={styles.rowShareArrowStem} />
      <View style={[styles.rowShareArrowHead, styles.rowShareArrowHeadLeft]} />
      <View style={[styles.rowShareArrowHead, styles.rowShareArrowHeadRight]} />
    </View>
  );
}

const DETAIL_TABS: Array<{ key: DetailTab; label: string }> = [
  { key: 'headers', label: 'Headers' },
  { key: 'request', label: 'Request' },
  { key: 'response', label: 'Response' },
];

function getDefaultTab(_entry: NetworkEntry): DetailTab {
  return 'headers';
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
  rowMeta: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowShareButton: {
    padding: 4,
    marginRight: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowShareIcon: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowShareBox: {
    position: 'absolute',
    bottom: 0,
    width: 9,
    height: 6,
    borderWidth: 1.2,
    borderTopWidth: 0,
    borderColor: colors.muted,
    borderRadius: 2,
  },
  rowShareArrowStem: {
    position: 'absolute',
    top: -1,
    width: 2,
    height: 7,
    borderRadius: 1,
    backgroundColor: colors.muted,
  },
  rowShareArrowHead: {
    position: 'absolute',
    top: -1,
    width: 6,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.muted,
  },
  rowShareArrowHeadLeft: {
    transform: [{ rotate: '-40deg' }],
    left: 2,
  },
  rowShareArrowHeadRight: {
    transform: [{ rotate: '40deg' }],
    right: 2,
  },
  statusBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginRight: spacing.sm,
    borderWidth: 1,
  },
  statusText: {
    fontSize: fontSizes.xs,
    fontWeight: '700',
  },
  method: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: '600',
    marginRight: spacing.sm,
  },
  duration: {
    color: colors.muted,
    fontSize: fontSizes.sm,
  },
  url: {
    color: colors.text,
    fontSize: fontSizes.md,
    marginTop: spacing.sm,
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
  detailTabs: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  detailTab: {
    flex: 1,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    alignItems: 'center',
  },
  detailTabActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.2)',
  },
  detailTabText: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    fontWeight: '600',
  },
  detailTabTextActive: {
    color: colors.text,
  },
  responseMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaText: {
    color: colors.muted,
    fontSize: fontSizes.sm,
  },
});
