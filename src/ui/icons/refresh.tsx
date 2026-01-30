import React from "react";
import { View, StyleSheet } from "react-native";
import { colors } from "../styles";

type RefreshIconProps = {
  size?: number;
  color?: string;
  strokeWidth?: number;
};

const RefreshIcon = ({ size, color, strokeWidth }: RefreshIconProps) => {
  const styles = getStyles({ size, color: colors.text, strokeWidth });
  return (
    <View style={styles.container}>
      <View style={styles.circle} />
      <View style={styles.capEnd} />
      <View style={styles.arrow} />
    </View>
  );
};

const getStyles = ({
  size = 16,
  color = colors.text,
  strokeWidth = 2.5,
}: RefreshIconProps) => {
  const arrowSize = size * 0.3; // Arrow is 30% of the container

  return StyleSheet.create({
    container: {
      width: size,
      height: size,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: "transparent",
    },
    circle: {
      position: "absolute",
      width: size,
      height: size,
      borderRadius: size / 2,
      borderWidth: strokeWidth,
      borderRightWidth: 0,
      borderColor: color,
      transform: [{ rotate: "15deg" }],
    },
    capEnd: {
      position: "absolute",
      width: strokeWidth,
      height: strokeWidth,
      borderTopRightRadius: strokeWidth / 0.9,
      borderBottomRightRadius: strokeWidth / 0.9,
      borderWidth: 0,
      borderRightWidth: strokeWidth,
      borderColor: color,
      bottom: size * 0.03,
      right: size * 0.26,
      transform: [{ rotate: "-24deg" }],
    },
    arrow: {
      position: "absolute",
      width: arrowSize,
      height: arrowSize,
      borderTopWidth: strokeWidth,
      borderRightWidth: strokeWidth,
      borderStyle: "solid",
      borderColor: color,
      top: size * 0.07,
      right: size * 0.02,
      transform: [{ rotate: "85deg" }],
    },
  });
};

export default RefreshIcon;
