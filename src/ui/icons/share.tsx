import React from "react";
import { View, StyleSheet } from "react-native";
import { colors } from "../styles";

const ShareIcon = () => {
  return (
    <View style={styles.shareIcon}>
      <View style={styles.shareBox} />
      <View style={styles.shareArrowStem} />
      <View style={[styles.shareArrowHead, styles.shareArrowHeadLeft]} />
      <View style={[styles.shareArrowHead, styles.shareArrowHeadRight]} />
    </View>
  );
};

const styles = StyleSheet.create({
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

export default ShareIcon;
