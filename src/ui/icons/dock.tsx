import React from "react";
import { View, StyleSheet } from "react-native";
import { colors } from "../styles";

const DockIcon = ({ position }: { position: "top" | "bottom" }) => {
  const rotation = position === "bottom" ? "-135deg" : "45deg";
  return (
    <View style={[styles.dockChevron, { transform: [{ rotate: rotation }] }]} />
  );
};

const styles = StyleSheet.create({
  dockChevron: {
    width: 12,
    height: 12,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.text,
  },
});

export default DockIcon;
