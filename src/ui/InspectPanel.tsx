import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  StatusBar,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import { ErrorEntry, LogEntry, NetworkEntry } from "../types";
import { safeStringify } from "../utils";
import { colors, fontSizes, radii, spacing } from "./styles";
import { ErrorList } from "./ErrorList";
import { LogList } from "./LogList";
import { NetworkList } from "./NetworkList";

type InspectPanelProps = {
  visible: boolean;
  position: "top" | "bottom";
  onTogglePosition?: () => void;
  onClose: () => void;
  onClearTab: (tab: TabKey) => void;
  onShare: () => void;
  onShareNetworkEntry?: (entry: NetworkEntry) => void;
  networkEntries: NetworkEntry[];
  errors: ErrorEntry[];
  logs: LogEntry[];
};

type TabKey = "logs" | "network" | "errors";

type TabConfig = {
  key: TabKey;
  label: string;
};

const TABS: TabConfig[] = [
  { key: "network", label: "Network" },
  { key: "logs", label: "Logs" },
  { key: "errors", label: "Errors" },
];

export function InspectPanel({
  visible,
  position,
  onTogglePosition,
  onClose,
  onClearTab,
  onShare,
  onShareNetworkEntry,
  networkEntries,
  errors,
  logs,
}: InspectPanelProps) {
  const { height: windowHeight } = useWindowDimensions();
  const { minHeight, maxHeight, defaultHeight } = useMemo(() => {
    const max = Math.max(320, Math.round(windowHeight * 0.92));
    const min = Math.max(220, Math.round(windowHeight * 0.35));
    const initial = clamp(Math.round(windowHeight * 0.5), min, max);
    return { minHeight: min, maxHeight: max, defaultHeight: initial };
  }, [windowHeight]);
  const heightAnim = useRef(
    new Animated.Value(visible ? defaultHeight : 0)
  ).current;
  const lastOpenHeight = useRef(defaultHeight);
  const dragStartHeight = useRef(defaultHeight);
  const [activeTab, setActiveTab] = useState<TabKey>("network");
  const [filters, setFilters] = useState<{
    logs: string;
    network: string;
    errors: string;
  }>({
    logs: "",
    network: "",
    errors: "",
  });

  useEffect(() => {
    const clamped = clamp(lastOpenHeight.current, minHeight, maxHeight);
    lastOpenHeight.current = clamped;
    if (visible) {
      heightAnim.setValue(clamped);
    }
  }, [minHeight, maxHeight, heightAnim, visible]);

  useEffect(() => {
    const toValue = visible ? lastOpenHeight.current : 0;
    Animated.timing(heightAnim, {
      toValue,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [heightAnim, visible]);

  const handleResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          dragStartHeight.current = lastOpenHeight.current;
        },
        onPanResponderMove: (_, gesture) => {
          const delta = position === "bottom" ? -gesture.dy : gesture.dy;
          const next = clamp(
            dragStartHeight.current + delta,
            minHeight,
            maxHeight
          );
          lastOpenHeight.current = next;
          heightAnim.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const delta = position === "bottom" ? -gesture.dy : gesture.dy;
          const next = clamp(
            dragStartHeight.current + delta,
            minHeight,
            maxHeight
          );
          lastOpenHeight.current = next;
          heightAnim.setValue(next);
        },
        onPanResponderTerminate: (_, gesture) => {
          const delta = position === "bottom" ? -gesture.dy : gesture.dy;
          const next = clamp(
            dragStartHeight.current + delta,
            minHeight,
            maxHeight
          );
          lastOpenHeight.current = next;
          heightAnim.setValue(next);
        },
      }),
    [heightAnim, maxHeight, minHeight, position]
  );

  const tabs = useMemo(() => {
    return {
      logs: logs.length,
      network: networkEntries.length,
      errors: errors.length,
    };
  }, [logs.length, networkEntries.length, errors.length]);

  const filteredLogs = useMemo(
    () => filterLogs(logs, filters.logs),
    [logs, filters.logs]
  );
  const filteredNetwork = useMemo(
    () => filterNetwork(networkEntries, filters.network),
    [networkEntries, filters.network]
  );
  const filteredErrors = useMemo(
    () => filterErrors(errors, filters.errors),
    [errors, filters.errors]
  );

  const activeFilter = filters[activeTab];
  const filterPlaceholder =
    activeTab === "logs"
      ? "Filter logs"
      : activeTab === "network"
      ? "Filter network"
      : "Filter errors";
  const clearLabel =
    activeTab === "logs"
      ? "Clear Logs"
      : activeTab === "network"
      ? "Clear Network"
      : "Clear Errors";

  return (
    <Animated.View
      style={[
        styles.panel,
        position === "top" ? styles.panelTop : styles.panelBottom,
        position === "top" ? styles.panelShadowTop : styles.panelShadowBottom,
        { height: heightAnim },
      ]}
      pointerEvents={visible ? "auto" : "none"}
    >
      <SafeAreaView
        style={[
          styles.safeArea,
          position === "top" ? styles.safeAreaTop : null,
        ]}
      >
        {position === "bottom" ? (
          <View style={styles.handleContainer} {...handleResponder.panHandlers}>
            <View style={styles.handleBar} />
            {onTogglePosition ? (
              <Pressable
                onPress={onTogglePosition}
                style={styles.handleDockToggle}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={
                  position === "bottom"
                    ? "Dock inspector to top"
                    : "Dock inspector to bottom"
                }
              >
                <DockIcon position={position} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View style={styles.header}>
          <Text style={styles.title}>Inspect</Text>
          <Pressable onPress={onClose} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Close</Text>
          </Pressable>
        </View>

        <View style={styles.tabBar}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.tabButton, isActive && styles.tabButtonActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text
                  style={[styles.tabText, isActive && styles.tabTextActive]}
                >
                  {tab.label} {tabs[tab.key]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.content}>
          {activeTab === "logs" ? <LogList entries={filteredLogs} /> : null}
          {activeTab === "network" ? (
            <NetworkList
              entries={filteredNetwork}
              onShareEntry={onShareNetworkEntry}
            />
          ) : null}
          {activeTab === "errors" ? (
            <ErrorList entries={filteredErrors} />
          ) : null}
        </View>

        <View style={styles.footer}>
          <Pressable
            style={styles.footerButton}
            onPress={() => onClearTab(activeTab)}
          >
            <Text style={styles.footerButtonText}>{clearLabel}</Text>
          </Pressable>
          <TextInput
            value={activeFilter}
            onChangeText={(value) =>
              setFilters((prev) => ({
                ...prev,
                [activeTab]: value,
              }))
            }
            placeholder={filterPlaceholder}
            placeholderTextColor={colors.muted}
            style={styles.footerSearchInput}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
          <Pressable
            style={styles.footerIconButton}
            onPress={onShare}
            accessibilityLabel="Share"
          >
            <ShareIcon />
          </Pressable>
        </View>
        {position === "top" ? (
          <View style={styles.handleContainer} {...handleResponder.panHandlers}>
            <View style={styles.handleBar} />
            {onTogglePosition ? (
              <Pressable
                onPress={onTogglePosition}
                style={styles.handleDockToggle}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={
                  position === "bottom"
                    ? "Dock inspector to top"
                    : "Dock inspector to bottom"
                }
              >
                <DockIcon position={position} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </SafeAreaView>
    </Animated.View>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

function filterLogs(entries: LogEntry[], query: string): LogEntry[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return entries;
  }

  return entries.filter((entry) => {
    const dataText = entry.data ? safeStringify(entry.data, 3) : "";
    const haystack = `${entry.message} ${dataText}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

function filterNetwork(entries: NetworkEntry[], query: string): NetworkEntry[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return entries;
  }

  return entries.filter((entry) => {
    const statusText = entry.status ? String(entry.status) : "";
    const haystack = `${entry.method} ${entry.url} ${statusText} ${
      entry.error ?? ""
    }`.toLowerCase();
    return haystack.includes(normalized);
  });
}

function filterErrors(entries: ErrorEntry[], query: string): ErrorEntry[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return entries;
  }

  return entries.filter((entry) => {
    const contextText = entry.context ? safeStringify(entry.context, 3) : "";
    const haystack = `${entry.message} ${
      entry.stack ?? ""
    } ${contextText}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

function DockIcon({ position }: { position: "top" | "bottom" }) {
  const rotation = position === "bottom" ? "-135deg" : "45deg";
  return (
    <View style={[styles.dockChevron, { transform: [{ rotate: rotation }] }]} />
  );
}

function ShareIcon() {
  return (
    <View style={styles.shareIcon}>
      <View style={styles.shareBox} />
      <View style={styles.shareArrowStem} />
      <View style={[styles.shareArrowHead, styles.shareArrowHeadLeft]} />
      <View style={[styles.shareArrowHead, styles.shareArrowHeadRight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 10,
  },
  panelTop: {
    borderBottomLeftRadius: radii.lg,
    borderBottomRightRadius: radii.lg,
  },
  panelBottom: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
  },
  panelShadowTop: {
    shadowOffset: { width: 0, height: 2 },
  },
  panelShadowBottom: {
    shadowOffset: { width: 0, height: -2 },
  },
  safeArea: {
    flex: 1,
  },
  safeAreaTop: {
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0,
  },
  handleContainer: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  handleDockToggle: {
    position: "absolute",
    right: spacing.lg,
    top: spacing.sm,
    bottom: spacing.sm,
    paddingHorizontal: spacing.xs,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.muted,
    opacity: 0.7,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    color: colors.text,
    fontSize: fontSizes.lg,
    fontWeight: "700",
  },
  headerButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerButtonText: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: "600",
  },
  tabBar: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    marginRight: spacing.sm,
  },
  tabButtonActive: {
    borderColor: colors.accent,
    backgroundColor: "rgba(34, 211, 238, 0.15)",
  },
  tabText: {
    color: colors.muted,
    fontSize: fontSizes.sm,
    fontWeight: "600",
  },
  tabTextActive: {
    color: colors.text,
  },
  content: {
    flex: 1,
  },
  footer: {
    flexDirection: "row",
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    alignItems: "center",
  },
  footerButton: {
    minWidth: 110,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    marginRight: spacing.md,
    flexShrink: 0,
  },
  footerSearchInput: {
    flex: 1,
    height: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: fontSizes.xs,
    marginRight: spacing.sm,
  },
  footerIconButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 0,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  footerPrimary: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  footerButtonText: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: "600",
  },
  footerPrimaryText: {
    color: colors.background,
  },
  dockChevron: {
    width: 12,
    height: 12,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.text,
  },
  shareIcon: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  shareBox: {
    position: "absolute",
    bottom: 1,
    width: 12,
    height: 8,
    borderWidth: 1.2,
    borderTopWidth: 0,
    borderColor: colors.text,
    borderRadius: 2,
  },
  shareArrowStem: {
    position: "absolute",
    top: 0,
    width: 2,
    height: 9,
    borderRadius: 1,
    backgroundColor: colors.text,
  },
  shareArrowHead: {
    position: "absolute",
    top: 0,
    width: 7,
    height: 2.2,
    borderRadius: 1,
    backgroundColor: colors.text,
  },
  shareArrowHeadLeft: {
    transform: [{ rotate: "-40deg" }],
    left: 3,
  },
  shareArrowHeadRight: {
    transform: [{ rotate: "40deg" }],
    right: 3,
  },
});
