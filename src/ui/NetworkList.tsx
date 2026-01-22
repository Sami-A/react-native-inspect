import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { NetworkEntry } from '../types';
import { DataBlock } from './DataBlock';
import { KeyValueList } from './KeyValueList';
import { Section } from './Section';
import { colors, fontSizes, radii, spacing } from './styles';

type NetworkListProps = {
  entries: NetworkEntry[];
};

type ExpandedState = Record<string, boolean>;
type DetailTab = 'request' | 'response' | 'headers';
type DetailTabState = Record<string, DetailTab>;

export function NetworkList({ entries }: NetworkListProps) {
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
      contentContainerStyle={styles.listContent}
      ListEmptyComponent={
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No network requests yet.</Text>
        </View>
      }
      renderItem={({ item }) => {
        const isExpanded = Boolean(expanded[item.id]);
        const statusLabel = item.status ? String(item.status) : item.error ? 'ERR' : '--';
        const statusColor = getStatusColor(item.status, item.error);
        const activeTab = detailTabs[item.id] ?? getDefaultTab(item);

        return (
          <View style={styles.card}>
            <Pressable onPress={() => toggleExpanded(item.id)}>
              <View style={styles.rowTop}>
                <View style={[styles.statusBadge, { backgroundColor: statusColor }]}>
                  <Text style={styles.statusText}>{statusLabel}</Text>
                </View>
                <Text style={styles.method}>{item.method.toUpperCase()}</Text>
                <Text style={styles.duration}>{item.duration}ms</Text>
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
                        <View style={[styles.statusBadge, { backgroundColor: statusColor }]}>
                          <Text style={styles.statusText}>{statusLabel}</Text>
                        </View>
                        <Text style={styles.metaText}>Duration {item.duration}ms</Text>
                      </View>
                    </Section>
                    <Section title="Response Body">
                      <DataBlock value={item.responseBody} />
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

const DETAIL_TABS: Array<{ key: DetailTab; label: string }> = [
  { key: 'headers', label: 'Headers' },
  { key: 'request', label: 'Request' },
  { key: 'response', label: 'Response' },
];

function getDefaultTab(entry: NetworkEntry): DetailTab {
  if (entry.error) {
    return 'response';
  }

  if (entry.status && entry.status >= 400) {
    return 'response';
  }

  return 'request';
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
  statusBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginRight: spacing.sm,
  },
  statusText: {
    color: colors.background,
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
    marginLeft: 'auto',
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
