import React, { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { DataBlock } from "./DataBlock";
import { colors, fontSizes, radii, spacing } from "./styles";

export type StorageEntry = {
  key: string;
  value: string | null;
  size: number;
  truncated: boolean;
};

type StorageListProps = {
  entries: StorageEntry[];
  isAvailable: boolean;
  isLoading: boolean;
  errorMessage?: string | null;
  onCopyEntry?: (entry: StorageEntry) => void;
  onViewEntry?: (entry: StorageEntry) => void;
};

type ExpandedState = Record<string, boolean>;

export function StorageList({
  entries,
  isAvailable,
  isLoading,
  errorMessage,
  onCopyEntry,
  onViewEntry,
}: StorageListProps) {
  const [expanded, setExpanded] = useState<ExpandedState>({});

  const toggleExpanded = useCallback((key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  if (!isAvailable) {
    return (
      <View style={styles.emptyState}>
        <Text style={styles.emptyText}>Storage not available.</Text>
      </View>
    );
  }

  if (errorMessage) {
    return (
      <View style={styles.emptyState}>
        <Text style={styles.emptyText}>{errorMessage}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.emptyState}>
        <Text style={styles.emptyText}>Loading storage…</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={entries}
      keyExtractor={(item) => item.key}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.listContent}
      ListEmptyComponent={
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No storage entries yet.</Text>
        </View>
      }
      renderItem={({ item }) => {
        const isExpanded = Boolean(expanded[item.key]);

        return (
          <View style={styles.card}>
            <View style={styles.rowTop}>
              <Text style={styles.storageKey} numberOfLines={1}>
                {item.key}
              </Text>
              <Text style={styles.storageSize}>{formatBytes(item.size)}</Text>
            </View>
            {isExpanded ? (
              <DataBlock
                value={item.value}
                emptyText="Empty value."
                layout="scroll"
              />
            ) : (
              <Text style={styles.hiddenText}>Value hidden</Text>
            )}
            <View style={styles.actionRow}>
              <Pressable
                onPress={() => toggleExpanded(item.key)}
                style={styles.toggleButton}
              >
                <Text style={styles.toggleText}>
                  {isExpanded ? "Hide value" : "Show value"}
                </Text>
              </Pressable>
              {onViewEntry ? (
                <Pressable
                  onPress={() => onViewEntry(item)}
                  style={styles.toggleButton}
                >
                  <Text style={styles.toggleText}>Open</Text>
                </Pressable>
              ) : null}
              {onCopyEntry ? (
                <Pressable
                  onPress={() => onCopyEntry(item)}
                  style={styles.toggleButton}
                >
                  <Text style={styles.toggleText}>Copy</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      }}
    />
  );
}

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) {
    return "0 B";
  }

  if (size < 1024) {
    return `${size} B`;
  }

  const kb = size / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }

  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

const styles = StyleSheet.create({
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  emptyState: {
    alignItems: "center",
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
    flexDirection: "row",
    alignItems: "center",
  },
  storageKey: {
    flex: 1,
    color: colors.text,
    fontSize: fontSizes.md,
    fontWeight: "600",
    marginRight: spacing.sm,
  },
  storageSize: {
    color: colors.muted,
    fontSize: fontSizes.xs,
  },
  hiddenText: {
    color: colors.muted,
    fontSize: fontSizes.sm,
    marginTop: spacing.sm,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.sm,
    gap: spacing.md,
  },
  toggleButton: {
    alignSelf: "flex-start",
  },
  toggleText: {
    color: colors.accent,
    fontSize: fontSizes.xs,
    fontWeight: "600",
  },
});
