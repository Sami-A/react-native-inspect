import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { ErrorEntry, LogEntry, NetworkEntry } from '../types';
import { colors, fontSizes, radii, spacing } from './styles';
import { ErrorList } from './ErrorList';
import { LogList } from './LogList';
import { NetworkList } from './NetworkList';

type InspectPanelProps = {
  visible: boolean;
  onClose: () => void;
  onClear: () => void;
  onShare: () => void;
  networkEntries: NetworkEntry[];
  errors: ErrorEntry[];
  logs: LogEntry[];
};

type TabKey = 'logs' | 'network' | 'errors';

type TabConfig = {
  key: TabKey;
  label: string;
};

const TABS: TabConfig[] = [
  { key: 'logs', label: 'Logs' },
  { key: 'network', label: 'Network' },
  { key: 'errors', label: 'Errors' },
];

export function InspectPanel({
  visible,
  onClose,
  onClear,
  onShare,
  networkEntries,
  errors,
  logs,
}: InspectPanelProps) {
  const { height: windowHeight } = useWindowDimensions();
  const { minHeight, maxHeight, defaultHeight } = useMemo(() => {
    const max = Math.max(320, Math.round(windowHeight * 0.92));
    const min = Math.max(220, Math.round(windowHeight * 0.35));
    const initial = clamp(Math.round(windowHeight * 0.72), min, max);
    return { minHeight: min, maxHeight: max, defaultHeight: initial };
  }, [windowHeight]);
  const heightAnim = useRef(new Animated.Value(defaultHeight)).current;
  const heightRef = useRef(defaultHeight);
  const translateY = useRef(new Animated.Value(defaultHeight)).current;
  const dragStartHeight = useRef(defaultHeight);
  const [activeTab, setActiveTab] = useState<TabKey>('logs');

  useEffect(() => {
    const clamped = clamp(heightRef.current, minHeight, maxHeight);
    heightRef.current = clamped;
    heightAnim.setValue(clamped);
    if (!visible) {
      translateY.setValue(clamped);
    }
  }, [minHeight, maxHeight, heightAnim, translateY, visible]);

  useEffect(() => {
    const toValue = visible ? 0 : heightRef.current;
    Animated.timing(translateY, {
      toValue,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [translateY, visible]);

  const handleResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStartHeight.current = heightRef.current;
        },
        onPanResponderMove: (_, gesture) => {
          const next = clamp(dragStartHeight.current - gesture.dy, minHeight, maxHeight);
          heightRef.current = next;
          heightAnim.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const next = clamp(dragStartHeight.current - gesture.dy, minHeight, maxHeight);
          heightRef.current = next;
          heightAnim.setValue(next);
        },
        onPanResponderTerminate: (_, gesture) => {
          const next = clamp(dragStartHeight.current - gesture.dy, minHeight, maxHeight);
          heightRef.current = next;
          heightAnim.setValue(next);
        },
      }),
    [heightAnim, maxHeight, minHeight],
  );

  const tabs = useMemo(() => {
    return {
      logs: logs.length,
      network: networkEntries.length,
      errors: errors.length,
    };
  }, [logs.length, networkEntries.length, errors.length]);

  return (
    <View style={styles.overlayRoot} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View
        style={[
          styles.panel,
          { height: heightAnim, transform: [{ translateY }] },
        ]}
        pointerEvents="auto"
      >
        <View style={styles.handleContainer} {...handleResponder.panHandlers}>
          <View style={styles.handleBar} />
        </View>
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
                <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                  {tab.label} {tabs[tab.key]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.content}>
          {activeTab === 'logs' ? <LogList entries={logs} /> : null}
          {activeTab === 'network' ? <NetworkList entries={networkEntries} /> : null}
          {activeTab === 'errors' ? <ErrorList entries={errors} /> : null}
        </View>

        <View style={styles.footer}>
          <Pressable style={styles.footerButton} onPress={onClear}>
            <Text style={styles.footerButtonText}>Clear All</Text>
          </Pressable>
          <Pressable
            style={[styles.footerButton, styles.footerButtonLast, styles.footerPrimary]}
            onPress={onShare}
          >
            <Text style={[styles.footerButtonText, styles.footerPrimaryText]}>Share</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 9998,
    elevation: 9998,
  },
  panel: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    elevation: 14,
  },
  handleContainer: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.muted,
    opacity: 0.7,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    color: colors.text,
    fontSize: fontSizes.lg,
    fontWeight: '700',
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
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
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
    backgroundColor: 'rgba(34, 211, 238, 0.15)',
  },
  tabText: {
    color: colors.muted,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  tabTextActive: {
    color: colors.text,
  },
  content: {
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    marginRight: spacing.md,
  },
  footerButtonLast: {
    marginRight: 0,
  },
  footerPrimary: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  footerButtonText: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  footerPrimaryText: {
    color: colors.background,
  },
});
