import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  findNodeHandle,
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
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
type NetworkStatusFilter = "all" | "success" | "error" | "pending";
type NetworkMethodFilter = "ALL" | "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

type TabConfig = {
  key: TabKey;
  label: string;
};

const TABS: TabConfig[] = [
  { key: "network", label: "Network" },
  { key: "logs", label: "Logs" },
  { key: "errors", label: "Errors" },
];

const NETWORK_STATUS_FILTERS: Array<{
  key: NetworkStatusFilter;
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "success", label: "Success" },
  { key: "error", label: "Error" },
  { key: "pending", label: "Pending" },
];

const NETWORK_METHOD_OPTIONS: NetworkMethodFilter[] = [
  "ALL",
  "GET",
  "POST",
  "PUT",
  "DELETE",
  "PATCH",
];

type DropdownOption<T extends string> = {
  label: string;
  value: T;
};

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
  const [networkStatusFilter, setNetworkStatusFilter] =
    useState<NetworkStatusFilter>("all");
  const [networkMethodFilter, setNetworkMethodFilter] =
    useState<NetworkMethodFilter>("ALL");
  const [openDropdown, setOpenDropdown] = useState<DropdownState | null>(null);
  const panelRef = useRef<View>(null);
  const statusTriggerRef = useRef<View>(null);
  const methodTriggerRef = useRef<View>(null);
  const [panelLayout, setPanelLayout] = useState({ width: 0, height: 0 });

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
    () =>
      filterNetwork(
        networkEntries,
        filters.network,
        networkStatusFilter,
        networkMethodFilter
      ),
    [networkEntries, filters.network, networkMethodFilter, networkStatusFilter]
  );
  const filteredErrors = useMemo(
    () => filterErrors(errors, filters.errors),
    [errors, filters.errors]
  );

  const statusOptions = useMemo<DropdownOption<NetworkStatusFilter>[]>(
    () =>
      NETWORK_STATUS_FILTERS.map((filter) => ({
        label: filter.label,
        value: filter.key,
      })),
    []
  );
  const methodOptions = useMemo<DropdownOption<NetworkMethodFilter>[]>(
    () =>
      NETWORK_METHOD_OPTIONS.map((method) => ({
        label: method,
        value: method,
      })),
    []
  );

  useEffect(() => {
    if (!visible) {
      setOpenDropdown(null);
    }
  }, [visible]);

  const openDropdownMenu = useCallback(
    (type: DropdownType) => {
      if (openDropdown?.type === type) {
        setOpenDropdown(null);
        return;
      }

      const triggerRef = type === "status" ? statusTriggerRef : methodTriggerRef;
      const options = type === "status" ? statusOptions : methodOptions;
      const panelNode = panelRef.current;
      const triggerNode = triggerRef.current;
      const panelHandle = panelNode ? findNodeHandle(panelNode) : null;
      if (!panelNode || !triggerNode || !panelHandle) {
        return;
      }

      if (typeof (triggerNode as any).measureLayout !== "function") {
        return;
      }

      (triggerNode as any).measureLayout(
        panelHandle,
        (left: number, top: number, width: number, height: number) => {
          if (
            !isFiniteNumber(left) ||
            !isFiniteNumber(top) ||
            !isFiniteNumber(width) ||
            !isFiniteNumber(height)
          ) {
            return;
          }

          const panelWidth = panelLayout.width;
          const panelHeight = panelLayout.height;
          if (
            !isFiniteNumber(panelWidth) ||
            !isFiniteNumber(panelHeight) ||
            panelWidth <= 0 ||
            panelHeight <= 0
          ) {
            return;
          }

          const menuWidth = Math.max(160, width);
          const optionHeight = 36;
          const menuPadding = spacing.sm * 2;
          const targetHeight = Math.min(
            panelHeight * 0.6,
            options.length * optionHeight + menuPadding
          );
          const spaceBelow = panelHeight - (top + height);
          const spaceAbove = top;
          const openDown = spaceBelow >= targetHeight || spaceBelow >= spaceAbove;
          const nextTop = openDown
            ? top + height + spacing.xs
            : Math.max(0, top - targetHeight - spacing.xs);
          const nextLeft = clamp(
            left,
            0,
            Math.max(0, panelWidth - menuWidth)
          );

          setOpenDropdown({
            type,
            top: nextTop,
            left: nextLeft,
            width: menuWidth,
            maxHeight: targetHeight,
          });
        },
        () => undefined
      );
    },
    [
      methodOptions,
      openDropdown?.type,
      panelLayout.height,
      panelLayout.width,
      statusOptions,
    ]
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
        styles.shell,
        { height: heightAnim },
        !visible ? styles.shellHidden : null,
      ]}
      pointerEvents={visible ? "auto" : "none"}
      onStartShouldSetResponderCapture={() => {
        Keyboard.dismiss();
        return false;
      }}
    >
      <View
        ref={panelRef}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          if (width !== panelLayout.width || height !== panelLayout.height) {
            setPanelLayout({ width, height });
          }
        }}
        style={[
          styles.panel,
          position === "top" ? styles.panelTop : styles.panelBottom,
          position === "top" ? styles.panelShadowTop : styles.panelShadowBottom,
        ]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.keyboardAvoider}
        >
          <SafeAreaView
            style={[
              styles.safeArea,
              position === "top" ? styles.safeAreaTop : styles.safeAreaBottom,
            ]}
          >
            {position === "bottom" ? (
              <View
                style={styles.handleContainer}
                {...handleResponder.panHandlers}
              >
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
                    style={[
                      styles.tabButton,
                      isActive && styles.tabButtonActive,
                    ]}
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

            {activeTab === "network" ? (
              <View style={styles.networkFilterBar}>
                <View style={styles.filterDropdownRow}>
                  <FilterDropdown
                    label="Status"
                    value={networkStatusFilter}
                    options={statusOptions}
                    triggerRef={statusTriggerRef}
                    onOpen={() => openDropdownMenu("status")}
                  />
                  <View style={styles.filterDivider} />
                  <FilterDropdown
                    label="Method"
                    value={networkMethodFilter}
                    options={methodOptions}
                    triggerRef={methodTriggerRef}
                    onOpen={() => openDropdownMenu("method")}
                  />
                </View>
              </View>
            ) : null}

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
            {openDropdown ? (
              <View style={styles.dropdownOverlay} pointerEvents="box-none">
                <Pressable
                  style={styles.dropdownBackdrop}
                  onPress={() => setOpenDropdown(null)}
                />
                <View
                  style={[
                    styles.dropdownMenu,
                    {
                      top: openDropdown.top,
                      left: openDropdown.left,
                      width: openDropdown.width,
                      maxHeight: openDropdown.maxHeight,
                    },
                  ]}
                >
                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.dropdownMenuContent}
                  >
                    {(openDropdown.type === "status"
                      ? statusOptions
                      : methodOptions
                    ).map((option) => {
                      const isActive =
                        openDropdown.type === "status"
                          ? option.value === networkStatusFilter
                          : option.value === networkMethodFilter;
                      return (
                        <Pressable
                          key={option.value}
                          style={[
                            styles.dropdownOption,
                            isActive && styles.dropdownOptionActive,
                          ]}
                          onPress={() => {
                            if (openDropdown.type === "status") {
                              setNetworkStatusFilter(
                                option.value as NetworkStatusFilter
                              );
                            } else {
                              setNetworkMethodFilter(
                                option.value as NetworkMethodFilter
                              );
                            }
                            setOpenDropdown(null);
                          }}
                        >
                          <Text
                            style={[
                              styles.dropdownOptionText,
                              isActive && styles.dropdownOptionTextActive,
                            ]}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              </View>
            ) : null}
            {position === "top" ? (
              <View
                style={styles.handleContainer}
                {...handleResponder.panHandlers}
              >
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
        </KeyboardAvoidingView>
      </View>
    </Animated.View>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isFiniteNumber(value: number): boolean {
  return Number.isFinite(value);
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

function filterNetwork(
  entries: NetworkEntry[],
  query: string,
  statusFilter: NetworkStatusFilter,
  methodFilter: NetworkMethodFilter
): NetworkEntry[] {
  const normalized = normalizeQuery(query);
  const methodNormalized = methodFilter.toUpperCase();
  const shouldFilterMethod = methodNormalized !== "ALL";

  const matchesStatus = (entry: NetworkEntry): boolean => {
    if (statusFilter === "all") {
      return true;
    }

    if (statusFilter === "pending") {
      return Boolean(entry.pending);
    }

    if (statusFilter === "success") {
      return (
        typeof entry.status === "number" &&
        entry.status >= 200 &&
        entry.status < 300
      );
    }

    return Boolean(entry.error) || (entry.status ?? 0) >= 400;
  };

  if (!normalized && statusFilter === "all" && !shouldFilterMethod) {
    return entries;
  }

  return entries.filter((entry) => {
    if (!matchesStatus(entry)) {
      return false;
    }

    if (shouldFilterMethod && entry.method.toUpperCase() !== methodNormalized) {
      return false;
    }

    const statusText = entry.status ? String(entry.status) : "";
    const haystack = `${entry.method} ${entry.url} ${statusText} ${
      entry.error ?? ""
    }`.toLowerCase();
    return normalized ? haystack.includes(normalized) : true;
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

type DropdownType = "status" | "method";

type DropdownState = {
  type: DropdownType;
  top: number;
  left: number;
  width: number;
  maxHeight: number;
};

type FilterDropdownProps<T extends string> = {
  label: string;
  value: T;
  options: DropdownOption<T>[];
  triggerRef: React.RefObject<View>;
  onOpen: () => void;
};

function FilterDropdown<T extends string>({
  label,
  value,
  options,
  triggerRef,
  onOpen,
}: FilterDropdownProps<T>) {
  const selected = options.find((option) => option.value === value);

  return (
    <View style={styles.dropdownRoot}>
      <Text style={styles.filterLabel}>{label}</Text>
      <View ref={triggerRef}>
        <Pressable
          style={styles.dropdownTrigger}
          onPress={() => {
            Keyboard.dismiss();
            onOpen();
          }}
        >
          <Text style={styles.dropdownTriggerText}>
            {selected?.label ?? value}
          </Text>
          <View style={styles.dropdownCaret} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    backgroundColor: colors.shell,
    paddingTop: spacing.md,
    overflow: "hidden",
  },
  shellHidden: {
    paddingTop: 0,
    opacity: 0,
    backgroundColor: "transparent",
  },
  panel: {
    flex: 1,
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
  keyboardAvoider: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  safeAreaTop: {
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0,
  },
  safeAreaBottom: {
    paddingBottom: Platform.OS === "android" ? spacing.lg : 0,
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
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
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
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
    marginRight: spacing.sm,
    justifyContent: "center",
  },
  tabButtonActive: {
    borderColor: colors.pillBorderActive,
    backgroundColor: colors.pillBgActive,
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
  networkFilterBar: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  filterDropdownRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  filterLabel: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    fontWeight: "600",
    marginRight: spacing.xs,
  },
  filterDivider: {
    width: 1,
    height: 14,
    backgroundColor: colors.border,
    marginHorizontal: spacing.sm,
  },
  dropdownRoot: {
    flexDirection: "row",
    alignItems: "center",
  },
  dropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
  },
  dropdownTriggerText: {
    color: colors.text,
    fontSize: fontSizes.xs,
    fontWeight: "600",
  },
  dropdownCaret: {
    width: 6,
    height: 6,
    borderRightWidth: 1.5,
    borderBottomWidth: 1.5,
    borderColor: colors.text,
    marginLeft: spacing.xs,
    transform: [{ rotate: "45deg" }],
  },
  dropdownBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
  },
  dropdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
  },
  dropdownMenu: {
    position: "absolute",
    minWidth: 160,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    zIndex: 31,
  },
  dropdownMenuContent: {
    paddingBottom: spacing.xs,
  },
  dropdownOption: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
  },
  dropdownOptionActive: {
    backgroundColor: colors.pillBgActive,
  },
  dropdownOptionText: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: "600",
  },
  dropdownOptionTextActive: {
    color: colors.text,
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
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
    alignItems: "center",
    marginRight: spacing.md,
    flexShrink: 0,
  },
  footerSearchInput: {
    flex: 1,
    height: 36,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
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
