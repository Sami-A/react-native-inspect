import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { colors, fontSizes, radii } from './styles';

type InspectBubbleProps = {
  count: number;
  onPress: () => void;
  hidden?: boolean;
};

const BUBBLE_SIZE = 56;
const EDGE_MARGIN = 16;

type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

type Position = {
  x: number;
  y: number;
};

export function InspectBubble({ count, onPress, hidden = false }: InspectBubbleProps) {
  const { width, height } = useWindowDimensions();
  const initialPosition = useMemo<Position>(() => {
    if (!width || !height) {
      return { x: EDGE_MARGIN, y: EDGE_MARGIN };
    }

    const bounds = getBounds(width, height);
    return { x: bounds.maxX, y: bounds.maxY };
  }, [width, height]);
  const pan = useRef(new Animated.ValueXY(initialPosition)).current;
  const position = useRef<Position>(initialPosition);
  const hasPosition = useRef(width > 0 && height > 0);
  const dragStart = useRef<Position>(initialPosition);

  useEffect(() => {
    if (!width || !height) {
      return;
    }

    const bounds = getBounds(width, height);
    const next = hasPosition.current
      ? clampPosition(position.current, bounds)
      : { x: bounds.maxX, y: bounds.maxY };

    hasPosition.current = true;
    position.current = next;
    pan.setValue(next);
  }, [width, height, pan]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          dragStart.current = position.current;
        },
        onPanResponderMove: (_, gesture) => {
          const bounds = getBounds(width, height);
          const next = clampPosition(
            {
              x: dragStart.current.x + gesture.dx,
              y: dragStart.current.y + gesture.dy,
            },
            bounds,
          );
          pan.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const bounds = getBounds(width, height);
          const next = clampPosition(
            {
              x: dragStart.current.x + gesture.dx,
              y: dragStart.current.y + gesture.dy,
            },
            bounds,
          );
          position.current = next;
          pan.setValue(next);
        },
        onPanResponderTerminate: (_, gesture) => {
          const bounds = getBounds(width, height);
          const next = clampPosition(
            {
              x: dragStart.current.x + gesture.dx,
              y: dragStart.current.y + gesture.dy,
            },
            bounds,
          );
          position.current = next;
          pan.setValue(next);
        },
      }),
    [pan, width, height],
  );

  const badgeText = count > 99 ? '99+' : String(count);

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[
        styles.bubble,
        { transform: pan.getTranslateTransform() },
        hidden ? styles.hidden : null,
      ]}
      {...panResponder.panHandlers}
    >
      <Pressable onPress={onPress} style={styles.pressable}>
        <Text style={styles.title}>Inspect</Text>
        {count > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badgeText}</Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

function getBounds(width: number, height: number): Bounds {
  const maxX = Math.max(EDGE_MARGIN, width - BUBBLE_SIZE - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, height - BUBBLE_SIZE - EDGE_MARGIN);

  return {
    minX: EDGE_MARGIN,
    maxX,
    minY: EDGE_MARGIN,
    maxY,
  };
}

function clampPosition(position: Position, bounds: Bounds): Position {
  return {
    x: clamp(position.x, bounds.minX, bounds.maxX),
    y: clamp(position.y, bounds.minY, bounds.maxY),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accentStrong,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 9999,
    zIndex: 9999,
  },
  hidden: {
    opacity: 0,
  },
  pressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.badgeBg,
    borderWidth: 1,
    borderColor: colors.badgeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.text,
    fontSize: fontSizes.xs,
    fontWeight: '700',
  },
});
