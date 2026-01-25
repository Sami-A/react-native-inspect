import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { DataBlock } from "./DataBlock";
import { colors, fontSizes, radii, spacing } from "./styles";

type InspectorErrorBoundaryProps = {
  children: React.ReactNode;
  onRecover: () => void;
};

type InspectorErrorBoundaryState = {
  hasError: boolean;
  error: Error | null;
  showDetails: boolean;
};

export class InspectorErrorBoundary extends React.Component<
  InspectorErrorBoundaryProps,
  InspectorErrorBoundaryState
> {
  state: InspectorErrorBoundaryState = {
    hasError: false,
    error: null,
    showDetails: false,
  };

  static getDerivedStateFromError(error: Error): InspectorErrorBoundaryState {
    return { hasError: true, error, showDetails: false };
  }

  handleRecover = () => {
    this.setState({ hasError: false, error: null, showDetails: false });
    this.props.onRecover();
  };

  toggleDetails = () => {
    this.setState((prev) => ({ ...prev, showDetails: !prev.showDetails }));
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const errorPayload = this.state.error
      ? {
          message: this.state.error.message,
          stack: this.state.error.stack,
        }
      : null;

    return (
      <View style={styles.boundaryRoot} pointerEvents="box-none">
        <View style={styles.card}>
          <Text style={styles.title}>Inspector paused</Text>
          <Text style={styles.subtitle}>
            Something went wrong in the inspector UI.
          </Text>
          <View style={styles.actions}>
            <Pressable onPress={this.handleRecover} style={styles.recoverButton}>
              <Text style={styles.recoverText}>Restart Inspector</Text>
            </Pressable>
            <Pressable
              onPress={this.toggleDetails}
              style={styles.infoButton}
              accessibilityLabel="Inspector error details"
            >
              <Text style={styles.infoText}>i</Text>
            </Pressable>
          </View>
          {this.state.showDetails ? (
            <View style={styles.details}>
              <DataBlock
                value={errorPayload}
                emptyText="No error details."
                layout="scroll"
              />
            </View>
          ) : null}
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  boundaryRoot: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.background,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSizes.md,
    fontWeight: "700",
  },
  subtitle: {
    color: colors.muted,
    fontSize: fontSizes.sm,
    marginTop: spacing.xs,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  recoverButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    backgroundColor: colors.pillBg,
  },
  recoverText: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: "600",
  },
  infoButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.pillBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  infoText: {
    color: colors.text,
    fontSize: fontSizes.sm,
    fontWeight: "700",
  },
  details: {
    marginTop: spacing.md,
  },
});
