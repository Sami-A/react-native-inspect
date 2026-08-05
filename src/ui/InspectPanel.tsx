import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  NativeModules,
  PanResponder,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  StatusBar,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import { ErrorEntry, LogEntry, NetworkEntry, StreamStatus } from "../types";
import { safeStringify } from "../utils";
import { InspectorErrorBoundary } from "./InspectorErrorBoundary";
import { colors, fontSizes, radii, spacing } from "./styles";
import { DataBlock } from "./DataBlock";
import { ErrorList } from "./ErrorList";
import { LogList } from "./LogList";
import { NetworkList } from "./NetworkList";
import { StorageEntry, StorageList } from "./StorageList";
import { CloseIcon, DockIcon, RefreshIcon, ShareIcon } from "./icons";

type InspectPanelProps = {
  visible: boolean;
  position: "top" | "bottom";
  onTogglePosition?: () => void;
  onClose: () => void;
  onClearTab: (tab: ClearTabKey) => void;
  onRecover?: () => void;
  onShare: () => void;
  onShareNetworkEntry?: (entry: NetworkEntry) => void;
  networkEntries: NetworkEntry[];
  errors: ErrorEntry[];
  logs: LogEntry[];
  streamStatus?: StreamStatus;
  onPairStream?: (input: string) => void;
  onUnpairStream?: () => void;
  // How much room the app should give up to the panel, reported only at rest:
  // when an open/close animation starts (its target is known up front) and when
  // a resize drag ends. Never per frame — the host insets the app with padding,
  // and doing that on every frame of an animation or a drag is exactly what read
  // as the app shaking. See panelDock in InspectProvider.
  onHeightSettled?: (height: number) => void;
};

type TabKey = "logs" | "network" | "errors" | "storage";
type ClearTabKey = "logs" | "network" | "errors";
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
  { key: "storage", label: "Storage" },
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

type StorageAdapter = {
  getAllKeys: () => Promise<string[]>;
  multiGet: (keys: string[]) => Promise<Array<[string, string | null]>>;
  getItem: (key: string) => Promise<string | null>;
};

type ClipboardAdapter = {
  setString: (value: string) => void;
};

const MAX_STORAGE_KEYS = 200;
const MAX_STORAGE_VALUE_LENGTH = 2000;

export function InspectPanel({
  visible,
  position,
  onTogglePosition,
  onClose,
  onClearTab,
  onRecover,
  onShare,
  onShareNetworkEntry,
  networkEntries,
  errors,
  logs,
  streamStatus,
  onPairStream,
  onUnpairStream,
  onHeightSettled,
}: InspectPanelProps) {
  const [streamInput, setStreamInput] = useState("");
  const [streamModalVisible, setStreamModalVisible] = useState(false);
  const streamPulseAnim = useRef(new Animated.Value(1)).current;

  // Close the modal on the *transition* into paired, so a successful connect
  // gets out of the way on its own. Opening it deliberately while already
  // paired (to reach Disconnect) is not a transition, so it stays put.
  const prevStreamState = useRef(streamStatus?.state);
  useEffect(() => {
    const was = prevStreamState.current;
    prevStreamState.current = streamStatus?.state;
    if (streamStatus?.state === "paired" && was !== "paired") {
      setStreamModalVisible(false);
      setStreamInput("");
    }
  }, [streamStatus?.state]);

  const streamPaused = streamStatus?.state === "paired" && streamStatus.paused === true;
  useEffect(() => {
    // A pulsing dot reads as traffic moving. Hold it steady and dimmed while
    // paused — the connection is alive, nothing is being sent.
    if (streamStatus?.state !== "paired" || streamPaused) {
      streamPulseAnim.setValue(streamPaused ? 0.35 : 1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(streamPulseAnim, {
          toValue: 0.25,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(streamPulseAnim, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [streamStatus?.state, streamPaused, streamPulseAnim]);
  const { height: windowHeight } = useWindowDimensions();
  const { minHeight, maxHeight, defaultHeight } = useMemo(() => {
    const max = Math.max(320, Math.round(windowHeight * 0.92));
    const min = Math.max(220, Math.round(windowHeight * 0.35));
    const initial = clamp(Math.round(windowHeight * 0.5), min, max);
    return { minHeight: min, maxHeight: max, defaultHeight: initial };
  }, [windowHeight]);
  const heightAnim = useRef(
    new Animated.Value(visible ? defaultHeight : 0),
  ).current;
  const lastOpenHeight = useRef(defaultHeight);
  const dragStartHeight = useRef(defaultHeight);
  const [activeTab, setActiveTab] = useState<TabKey>("network");
  const [filters, setFilters] = useState<{
    logs: string;
    network: string;
    errors: string;
    storage: string;
  }>({
    logs: "",
    network: "",
    errors: "",
    storage: "",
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
  const storageAdapter = useMemo(() => getStorageAdapter(), []);
  const [storageEntries, setStorageEntries] = useState<StorageEntry[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(
    Boolean(storageAdapter),
  );
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storageModal, setStorageModal] = useState<StorageModalState | null>(
    null,
  );
  const [storageModalLoading, setStorageModalLoading] = useState(false);
  const [storageModalError, setStorageModalError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const clamped = clamp(lastOpenHeight.current, minHeight, maxHeight);
    lastOpenHeight.current = clamped;
    if (visible) {
      heightAnim.setValue(clamped);
      // A rotation or a keyboard-driven window change can re-clamp the height
      // without any animation or gesture; the app's inset has to follow.
      onHeightSettled?.(clamped);
    }
  }, [minHeight, maxHeight, heightAnim, visible, onHeightSettled]);

  useEffect(() => {
    const toValue = visible ? lastOpenHeight.current : 0;
    // Reported before the animation rather than on its completion: the target is
    // known now, so the app reflows once, in step with the panel sliding in or
    // out, instead of sitting covered for 220ms and then jumping.
    onHeightSettled?.(toValue);
    Animated.timing(heightAnim, {
      toValue,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [heightAnim, visible, onHeightSettled]);

  const handleResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          dragStartHeight.current = lastOpenHeight.current;
        },
        // The drag itself only moves the panel, which overlaps the app for the
        // length of the gesture. Insetting the app on every frame instead would
        // re-lay out every screen under it 60 times a second — the shaking.
        onPanResponderMove: (_, gesture) => {
          const delta = position === "bottom" ? -gesture.dy : gesture.dy;
          const next = clamp(
            dragStartHeight.current + delta,
            minHeight,
            maxHeight,
          );
          lastOpenHeight.current = next;
          heightAnim.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const delta = position === "bottom" ? -gesture.dy : gesture.dy;
          const next = clamp(
            dragStartHeight.current + delta,
            minHeight,
            maxHeight,
          );
          lastOpenHeight.current = next;
          heightAnim.setValue(next);
          onHeightSettled?.(next);
        },
        onPanResponderTerminate: (_, gesture) => {
          const delta = position === "bottom" ? -gesture.dy : gesture.dy;
          const next = clamp(
            dragStartHeight.current + delta,
            minHeight,
            maxHeight,
          );
          lastOpenHeight.current = next;
          heightAnim.setValue(next);
          onHeightSettled?.(next);
        },
      }),
    [heightAnim, maxHeight, minHeight, position, onHeightSettled],
  );

  const tabs = useMemo(() => {
    return {
      logs: logs.length,
      network: networkEntries.length,
      errors: errors.length,
      storage: storageEntries.length,
    };
  }, [
    logs.length,
    networkEntries.length,
    errors.length,
    storageEntries.length,
  ]);

  const filteredLogs = useMemo(
    () => filterLogs(logs, filters.logs),
    [logs, filters.logs],
  );
  const filteredNetwork = useMemo(
    () =>
      filterNetwork(
        networkEntries,
        filters.network,
        networkStatusFilter,
        networkMethodFilter,
      ),
    [networkEntries, filters.network, networkMethodFilter, networkStatusFilter],
  );
  const filteredErrors = useMemo(
    () => filterErrors(errors, filters.errors),
    [errors, filters.errors],
  );
  const filteredStorage = useMemo(
    () => filterStorage(storageEntries, filters.storage),
    [filters.storage, storageEntries],
  );

  const statusOptions = useMemo<DropdownOption<NetworkStatusFilter>[]>(
    () =>
      NETWORK_STATUS_FILTERS.map((filter) => ({
        label: filter.label,
        value: filter.key,
      })),
    [],
  );
  const methodOptions = useMemo<DropdownOption<NetworkMethodFilter>[]>(
    () =>
      NETWORK_METHOD_OPTIONS.map((method) => ({
        label: method,
        value: method,
      })),
    [],
  );

  const loadStorage = useCallback(async () => {
    if (!storageAdapter) {
      setStorageAvailable(false);
      setStorageEntries([]);
      setStorageLoaded(true);
      return;
    }

    setStorageLoading(true);
    setStorageError(null);

    try {
      const keys = await storageAdapter.getAllKeys();
      const limitedKeys = keys.slice(0, MAX_STORAGE_KEYS);
      const pairs = limitedKeys.length
        ? await storageAdapter.multiGet(limitedKeys)
        : [];
      const entries = pairs
        .map(([key, value]) => {
          if (value === null || value === undefined) {
            return { key, value: null, size: 0, truncated: false };
          }
          const size = value.length;
          const truncated = truncateStorageValue(
            value,
            MAX_STORAGE_VALUE_LENGTH,
          );
          return {
            key,
            value: truncated.value,
            size,
            truncated: truncated.truncated,
          };
        })
        .sort((a, b) => a.key.localeCompare(b.key));
      setStorageEntries(entries);
      setStorageAvailable(true);
    } catch {
      setStorageError("Unable to read AsyncStorage.");
      setStorageEntries([]);
    } finally {
      setStorageLoading(false);
      setStorageLoaded(true);
    }
  }, [storageAdapter]);

  useEffect(() => {
    if (!visible) {
      setOpenDropdown(null);
    }
  }, [visible]);

  useEffect(() => {
    if (visible && !storageLoaded && !storageLoading) {
      loadStorage();
    }
  }, [loadStorage, storageLoaded, storageLoading, visible]);

  useEffect(() => {
    setStorageAvailable(Boolean(storageAdapter));
  }, [storageAdapter]);

  useEffect(() => {
    if (activeTab === "storage" && !storageLoaded && !storageLoading) {
      loadStorage();
    }
  }, [activeTab, loadStorage, storageLoaded, storageLoading]);

  const openDropdownMenu = useCallback(
    (type: DropdownType) => {
      if (openDropdown?.type === type) {
        setOpenDropdown(null);
        return;
      }

      const triggerRef =
        type === "status" ? statusTriggerRef : methodTriggerRef;
      const options = type === "status" ? statusOptions : methodOptions;
      const panelNode = panelRef.current;
      const triggerNode = triggerRef.current;
      if (!panelNode || !triggerNode) {
        return;
      }

      const resolveMenuPosition = (
        left: number,
        top: number,
        width: number,
        height: number,
        panelWidth: number,
        panelHeight: number,
      ) => {
        if (
          !isFiniteNumber(left) ||
          !isFiniteNumber(top) ||
          !isFiniteNumber(width) ||
          !isFiniteNumber(height) ||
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
          options.length * optionHeight + menuPadding,
        );
        const spaceBelow = panelHeight - (top + height);
        const spaceAbove = top;
        const openDown =
          spaceBelow >= targetHeight || spaceBelow >= spaceAbove;
        const nextTop = openDown
          ? top + height + spacing.xs
          : Math.max(0, top - targetHeight - spacing.xs);
        const nextLeft = clamp(left, 0, Math.max(0, panelWidth - menuWidth));

        setOpenDropdown({
          type,
          top: nextTop,
          left: nextLeft,
          width: menuWidth,
          maxHeight: targetHeight,
        });
      };

      if (
        typeof (panelNode as any).measureInWindow === "function" &&
        typeof (triggerNode as any).measureInWindow === "function"
      ) {
        (panelNode as any).measureInWindow(
          (
            panelX: number,
            panelY: number,
            panelWidth: number,
            panelHeight: number,
          ) => {
            (triggerNode as any).measureInWindow(
              (x: number, y: number, width: number, height: number) => {
                resolveMenuPosition(
                  x - panelX,
                  y - panelY,
                  width,
                  height,
                  panelWidth,
                  panelHeight,
                );
              },
            );
          },
        );
      }
    },
    [
      methodOptions,
      openDropdown?.type,
      panelLayout.height,
      panelLayout.width,
      statusOptions,
    ],
  );

  const activeFilter = filters[activeTab];
  const filterPlaceholder =
    activeTab === "logs"
      ? "Filter logs"
      : activeTab === "network"
        ? "Filter network"
        : activeTab === "errors"
          ? "Filter errors"
          : "Filter storage keys";
  const clearLabel =
    activeTab === "logs"
      ? "Clear Logs"
      : activeTab === "network"
        ? "Clear Network"
        : "Clear Errors";
  const clipboard = useMemo(() => getClipboardAdapter(), []);
  const handleFooterAction = useCallback(() => {
    if (activeTab === "storage") {
      return;
    }
    onClearTab(activeTab);
  }, [activeTab, onClearTab]);
  const handleCopyText = useCallback(
    async (text: string) => {
      if (!text) {
        return;
      }

      if (clipboard) {
        clipboard.setString(text);
        return;
      }

      try {
        await Share.share({ message: text, title: "React Native Inspect" });
      } catch {
        // Ignore share errors to avoid disrupting the host app.
      }
    },
    [clipboard],
  );
  const fetchStorageValue = useCallback(
    async (key: string): Promise<string | null> => {
      if (!storageAdapter) {
        return null;
      }

      try {
        return await storageAdapter.getItem(key);
      } catch {
        return null;
      }
    },
    [storageAdapter],
  );
  const handleCopyStorageEntry = useCallback(
    async (entry: StorageEntry) => {
      const value = entry.truncated
        ? await fetchStorageValue(entry.key)
        : entry.value;
      const payload = { key: entry.key, value };
      const text = safeStringify(payload, 2, 2);
      handleCopyText(text);
    },
    [fetchStorageValue, handleCopyText],
  );
  const handleCopyAllStorage = useCallback(() => {
    if (!storageEntries.length) {
      return;
    }

    const payload = storageEntries.map(({ key, value }) => ({ key, value }));
    const text = safeStringify(payload, 2, 2);
    handleCopyText(text);
  }, [handleCopyText, storageEntries]);
  const handleOpenStorageModal = useCallback(
    async (entry: StorageEntry) => {
      setStorageModalError(null);
      setStorageModalLoading(false);

      if (!entry.truncated) {
        setStorageModal({ key: entry.key, value: entry.value });
        return;
      }

      setStorageModal({ key: entry.key, value: null });
      setStorageModalLoading(true);
      const value = await fetchStorageValue(entry.key);
      if (value === null) {
        setStorageModalError("Unable to load full value.");
      }
      setStorageModal({ key: entry.key, value });
      setStorageModalLoading(false);
    },
    [fetchStorageValue],
  );
  const footerIconAction =
    activeTab === "storage" ? handleCopyAllStorage : onShare;
  const footerIconLabel = activeTab === "storage" ? "Copy storage" : "Share";
  const footerIcon = <ShareIcon />;

  // Dock + close always travel together, in whichever row is visually topmost.
  const cornerControls = (
    <View style={styles.cornerControls}>
      {onTogglePosition ? (
        <Pressable
          onPress={onTogglePosition}
          style={styles.cornerButton}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Dock inspector to bottom"
        >
          <DockIcon position={position} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onClose}
        style={styles.cornerButton}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel="Close inspector"
      >
        <CloseIcon />
      </Pressable>
    </View>
  );

  const handleRow = (
    <View style={styles.handleContainer} {...handleResponder.panHandlers}>
      <View style={styles.handleBar} />
      {position === "bottom" ? (
        <View style={styles.handleCorner}>{cornerControls}</View>
      ) : null}
    </View>
  );

  return (
    <Animated.View
      style={[
        styles.shell,
        position === "top" ? styles.shellTop : styles.shellBottom,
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
        <InspectorErrorBoundary onRecover={onRecover ?? onClose}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.keyboardAvoider}
          >
            {(() => {
              const Wrapper = position === "top" ? View : SafeAreaView;
              const wrapperStyle =
                position === "top"
                  ? [styles.safeArea, styles.safeAreaTopMinimal]
                  : [styles.safeArea, styles.safeAreaBottom];
              return (
                <Wrapper style={wrapperStyle}>
              {position === "bottom" ? handleRow : null}
              <View
                style={[
                  styles.header,
                  position === "top" ? styles.headerTopPosition : null,
                ]}
              >
                <Text style={styles.title}>Inspect</Text>
                <View style={styles.headerActions}>
                  {onPairStream ? (
                    <Pressable
                      style={styles.streamHeaderButton}
                      onPress={() => setStreamModalVisible(true)}
                      accessibilityLabel={
                        streamStatus?.state === "paired"
                          ? `Streaming to ${streamStatus.name}`
                          : streamStatus?.state === "unpaired"
                            ? "Disconnected — reconnect to Hatch"
                            : "Connect to Hatch"
                      }
                    >
                      {streamStatus?.state === "paired" ? (
                        <>
                          <Animated.View
                            style={[
                              styles.streamDot,
                              { opacity: streamPulseAnim },
                            ]}
                          />
                          <Text
                            style={styles.headerButtonText}
                            numberOfLines={1}
                          >
                            {streamPaused
                              ? "Paused"
                              : `Streaming to ${streamStatus.name}`}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.headerButtonText}>
                          {streamStatus?.state === "unpaired"
                            ? "Reconnect"
                            : "Connect"}
                        </Text>
                      )}
                    </Pressable>
                  ) : null}
                  {position === "top" ? cornerControls : null}
                </View>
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
                      onPress={() => {
                        if (tab.key === "storage") {
                          loadStorage();
                        }
                        setActiveTab(tab.key);
                      }}
                    >
                      <Text
                        style={[
                          styles.tabText,
                          isActive && styles.tabTextActive,
                        ]}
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
                {activeTab === "logs" ? (
                  <LogList entries={filteredLogs} />
                ) : null}
                {activeTab === "network" ? (
                  <NetworkList
                    entries={filteredNetwork}
                    onShareEntry={onShareNetworkEntry}
                  />
                ) : null}
                {activeTab === "errors" ? (
                  <ErrorList entries={filteredErrors} />
                ) : null}
                {activeTab === "storage" ? (
                  <StorageList
                    entries={filteredStorage}
                    isAvailable={storageAvailable}
                    isLoading={storageLoading}
                    errorMessage={storageError}
                    onCopyEntry={handleCopyStorageEntry}
                    onViewEntry={handleOpenStorageModal}
                  />
                ) : null}
              </View>

              <View style={styles.footer}>
                {activeTab !== "storage" ? (
                  <Pressable
                    style={styles.footerButton}
                    onPress={handleFooterAction}
                  >
                    <Text style={styles.footerButtonText}>{clearLabel}</Text>
                  </Pressable>
                ) : null}
                {activeTab === "storage" ? (
                  <Pressable
                    style={styles.footerRefreshButton}
                    onPress={loadStorage}
                    accessibilityLabel="Refresh storage"
                  >
                    <RefreshIcon size={20} />
                  </Pressable>
                ) : null}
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
                  onPress={footerIconAction}
                  accessibilityLabel={footerIconLabel}
                >
                  {footerIcon}
                </Pressable>
              </View>
              <StorageDetailModal
                entry={storageModal}
                loading={storageModalLoading}
                errorMessage={storageModalError}
                onClose={() => setStorageModal(null)}
              />
              {onPairStream ? (
                <StreamPairModal
                  visible={streamModalVisible}
                  status={streamStatus}
                  input={streamInput}
                  onChangeInput={setStreamInput}
                  onConnect={() => onPairStream(streamInput)}
                  onDisconnect={() => {
                    onUnpairStream?.();
                    setStreamModalVisible(false);
                  }}
                  onClose={() => setStreamModalVisible(false)}
                />
              ) : null}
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
                                  option.value as NetworkStatusFilter,
                                );
                              } else {
                                setNetworkMethodFilter(
                                  option.value as NetworkMethodFilter,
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
              {position === "top" ? handleRow : null}
                </Wrapper>
              );
            })()}
          </KeyboardAvoidingView>
        </InspectorErrorBoundary>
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

function formatStreamStatus(status?: StreamStatus): string {
  if (!status || status.state === "idle") return "Not streaming";
  if (status.state === "searching") return "Searching…";
  if (status.state === "paired") {
    return status.paused
      ? `Paused — ${status.name}'s inspector is closed`
      : `Paired to ${status.name}`;
  }
  if (status.state === "unpaired")
    return "Hatch dropped the connection — reconnect with a new code.";
  // status.message comes from the server/streamer as a short lowercase reason
  // ("expired", "wrong", "pairing failed") — capitalize it for display without
  // touching the value itself, since callers elsewhere compare it verbatim.
  return capitalizeFirst(status.message);
}

function capitalizeFirst(text: string): string {
  return text.length ? text[0].toUpperCase() + text.slice(1) : text;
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
  methodFilter: NetworkMethodFilter,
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

function filterStorage(entries: StorageEntry[], query: string): StorageEntry[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return entries;
  }

  return entries.filter((entry) => {
    const haystack = `${entry.key} ${entry.value ?? ""}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

type StorageModalState = {
  key: string;
  value: string | null;
};

function truncateStorageValue(
  value: string,
  maxLength: number,
): { value: string; truncated: boolean } {
  if (value.length <= maxLength) {
    return { value, truncated: false };
  }

  return { value: value.slice(0, maxLength), truncated: true };
}

function getStorageAdapter(): StorageAdapter | null {
  const jsModule = getAsyncStorageModule();
  if (
    jsModule &&
    typeof (jsModule as { getAllKeys?: unknown }).getAllKeys === "function" &&
    typeof (jsModule as { multiGet?: unknown }).multiGet === "function"
  ) {
    const getAllKeys = (
      jsModule as { getAllKeys: () => Promise<string[]> }
    ).getAllKeys.bind(jsModule);
    const multiGet = (
      jsModule as {
        multiGet: (keys: string[]) => Promise<Array<[string, string | null]>>;
      }
    ).multiGet.bind(jsModule);
    const getItem = async (key: string) => {
      if (typeof (jsModule as { getItem?: unknown }).getItem === "function") {
        return (
          jsModule as { getItem: (key: string) => Promise<string | null> }
        ).getItem(key);
      }
      const pairs = await multiGet([key]);
      return pairs[0]?.[1] ?? null;
    };
    return {
      getAllKeys,
      multiGet,
      getItem,
    };
  }

  const nativeModule =
    (NativeModules as { RNCAsyncStorage?: unknown }).RNCAsyncStorage ??
    (NativeModules as { RCTAsyncStorage?: unknown }).RCTAsyncStorage ??
    (NativeModules as { RNAsyncStorage?: unknown }).RNAsyncStorage ??
    (NativeModules as { AsyncStorage?: unknown }).AsyncStorage;

  if (
    !nativeModule ||
    typeof (nativeModule as { getAllKeys?: unknown }).getAllKeys !==
      "function" ||
    typeof (nativeModule as { multiGet?: unknown }).multiGet !== "function"
  ) {
    return null;
  }

  const getAllKeys = (
    nativeModule as { getAllKeys: (...args: unknown[]) => unknown }
  ).getAllKeys.bind(nativeModule);
  const multiGet = (
    nativeModule as { multiGet: (...args: unknown[]) => unknown }
  ).multiGet.bind(nativeModule);
  const getItem = async (key: string) => {
    const pairs = await callNativeStorage(
      multiGet,
      [[key]],
      [] as Array<[string, string | null]>,
    );
    return pairs[0]?.[1] ?? null;
  };

  return {
    getAllKeys: () => callNativeStorage(getAllKeys, [], []),
    multiGet: (keys: string[]) =>
      callNativeStorage(multiGet, [keys], [] as Array<[string, string | null]>),
    getItem,
  };
}

function getAsyncStorageModule(): unknown | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const module = require("@react-native-async-storage/async-storage");
    if (module && module.default) {
      return module.default;
    }
    return module;
  } catch {
    return null;
  }
}

function getClipboardAdapter(): ClipboardAdapter | null {
  const nativeModule =
    (NativeModules as { RNCClipboard?: unknown }).RNCClipboard ??
    (NativeModules as { Clipboard?: unknown }).Clipboard;

  if (
    !nativeModule ||
    typeof (nativeModule as { setString?: unknown }).setString !== "function"
  ) {
    return null;
  }

  const setString = (
    nativeModule as { setString: (value: string) => void }
  ).setString.bind(nativeModule);

  return { setString };
}

function callNativeStorage<T>(
  fn: (...args: unknown[]) => unknown,
  args: unknown[],
  fallback: T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const handleResult = (error: unknown, result: T) => {
      if (settled) {
        return;
      }
      settled = true;
      const hasError = Array.isArray(error)
        ? error.some(Boolean)
        : Boolean(error);
      if (hasError) {
        reject(error);
        return;
      }
      resolve(result ?? fallback);
    };

    const maybePromise = fn(...args, handleResult);
    if (
      maybePromise &&
      typeof (maybePromise as Promise<T>).then === "function"
    ) {
      (maybePromise as Promise<T>)
        .then((result) => {
          if (settled) {
            return;
          }
          settled = true;
          resolve(result ?? fallback);
        })
        .catch((error) => {
          if (settled) {
            return;
          }
          settled = true;
          reject(error);
        });
    }
  });
}

type StorageDetailModalProps = {
  entry: StorageModalState | null;
  loading: boolean;
  errorMessage: string | null;
  onClose: () => void;
};

function StorageDetailModal({
  entry,
  loading,
  errorMessage,
  onClose,
}: StorageDetailModalProps) {
  if (!entry) {
    return null;
  }

  return (
    <Modal
      visible={Boolean(entry)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.storageModalBackdrop}>
        <View style={styles.storageModalCard}>
          <View style={styles.storageModalHeader}>
            <Text style={styles.storageModalTitle}>Storage value</Text>
            <Pressable onPress={onClose} style={styles.storageModalClose}>
              <Text style={styles.storageModalCloseText}>Close</Text>
            </Pressable>
          </View>
          <Text style={styles.storageModalKey} numberOfLines={2}>
            {entry.key}
          </Text>
          {loading ? (
            <Text style={styles.storageModalStatus}>Loading…</Text>
          ) : errorMessage ? (
            <Text style={styles.storageModalStatus}>{errorMessage}</Text>
          ) : (
            <DataBlock
              value={entry.value}
              emptyText="Empty value."
              layout="scroll"
              scrollAxis="both"
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

type StreamPairModalProps = {
  visible: boolean;
  status?: StreamStatus;
  input: string;
  onChangeInput: (value: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onClose: () => void;
};

function StreamPairModal({
  visible,
  status,
  input,
  onChangeInput,
  onConnect,
  onDisconnect,
  onClose,
}: StreamPairModalProps) {
  const isPaired = status?.state === "paired";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.storageModalBackdrop} onPress={onClose}>
        <Pressable style={styles.storageModalCard} onPress={() => undefined}>
          <View style={styles.storageModalHeader}>
            <Text style={styles.storageModalTitle}>
              {isPaired ? "Streaming to Hatch" : "Connect to Hatch"}
            </Text>
            <Pressable onPress={onClose} style={styles.storageModalClose}>
              <Text style={styles.storageModalCloseText}>Cancel</Text>
            </Pressable>
          </View>
          {isPaired && status?.state === "paired" ? (
            <>
              <Text style={styles.streamModalStatus}>
                {status.paused
                  ? `Paused — ${status.name}'s inspector is closed. Capturing locally; sends resume when it reopens.`
                  : `Streaming to ${status.name}`}
              </Text>
              <Pressable
                style={[styles.footerButton, styles.streamModalButton]}
                onPress={onDisconnect}
              >
                <Text style={styles.footerButtonText}>Disconnect</Text>
              </Pressable>
            </>
          ) : (
            <>
              <TextInput
                value={input}
                onChangeText={onChangeInput}
                onSubmitEditing={onConnect}
                placeholder="6-digit code or host:port:code"
                placeholderTextColor={colors.muted}
                style={styles.streamModalInput}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                clearButtonMode="while-editing"
                returnKeyType="go"
              />
              <Text
                style={[
                  styles.streamModalStatus,
                  status?.state === "error" || status?.state === "unpaired"
                    ? styles.streamModalStatusError
                    : null,
                ]}
                numberOfLines={2}
              >
                {formatStreamStatus(status)}
              </Text>
              <Pressable
                style={[styles.footerButton, styles.streamModalButton]}
                onPress={onConnect}
              >
                <Text style={styles.footerButtonText}>Connect</Text>
              </Pressable>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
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
      <View ref={triggerRef} collapsable={false}>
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
    overflow: "hidden",
    zIndex: 9999,
    elevation: 9999,
  },
  shellTop: {
    paddingTop: 0,
  },
  shellBottom: {
    paddingTop: spacing.md,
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
    paddingTop: Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0,
  },
  safeAreaTopMinimal: {
    paddingTop:
      Platform.OS === "android"
        ? (StatusBar.currentHeight ?? 24)
        : 44,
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
  // top/bottom: 0 spans the FULL row rather than an inset sub-box. Insetting by
  // spacing.sm on each side left only a 4px box for a 20px icon to centre
  // within by overflowing symmetrically — correct in the algebra, but that
  // margin is thin enough that on-device pixel rounding broke the symmetry,
  // which is what made the X drift off-centre only in this (bottom-docked) row.
  handleCorner: {
    position: "absolute",
    right: spacing.lg,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  cornerControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  // No horizontal padding: it inset the icons a further spacing.xs from the
  // panel's right edge than the stream pill below them, which is what made the
  // two look out of line. cornerControls' gap already separates the icons from
  // each other, and hitSlop keeps the touch target big without adding width.
  cornerButton: {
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
  headerTopPosition: {
    paddingTop: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: fontSizes.lg,
    fontWeight: "700",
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
  storageModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  storageModalCard: {
    backgroundColor: colors.background,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    maxHeight: "80%",
  },
  storageModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  storageModalTitle: {
    color: colors.text,
    fontSize: fontSizes.md,
    fontWeight: "700",
  },
  storageModalClose: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
  },
  storageModalCloseText: {
    color: colors.text,
    fontSize: fontSizes.xs,
    fontWeight: "600",
  },
  storageModalKey: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    marginBottom: spacing.sm,
  },
  storageModalStatus: {
    color: colors.muted,
    fontSize: fontSizes.sm,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  streamHeaderButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
    // Spacing to whatever follows comes from headerActions' gap. As a margin it
    // also applied when the pill was last in the row, pushing it spacing.sm
    // further from the right edge than the icons above it.
    maxWidth: 170,
  },
  streamDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.success,
    marginRight: spacing.xs,
  },
  streamModalInput: {
    height: 40,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: fontSizes.sm,
    marginBottom: spacing.sm,
  },
  streamModalStatus: {
    color: colors.muted,
    fontSize: fontSizes.xs,
    marginBottom: spacing.md,
  },
  streamModalStatusError: {
    color: colors.danger,
  },
  streamModalButton: {
    alignSelf: "flex-start",
    marginRight: 0,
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
  footerRefreshButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
    alignItems: "center",
    justifyContent: "center",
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
});
