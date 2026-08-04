import React from "react";
import { View, StyleSheet } from "react-native";
import { colors } from "../styles";

const BAR = 14;
// A bar rotated 45° needs √2 times its length to fit. At width: BAR the ink
// overflowed the box by ~3px a side, so the box lined up with the Connect pill
// while the visible X hung past it. Sizing the box to the rotated ink makes the
// layout box and what you see the same rectangle, which is what the row aligns.
const BOX = Math.ceil(BAR * Math.SQRT2);

const CloseIcon = () => {
  return (
    <View style={styles.closeIcon}>
      <View style={[styles.closeBar, styles.closeBarForward]} />
      <View style={[styles.closeBar, styles.closeBarBackward]} />
    </View>
  );
};

const styles = StyleSheet.create({
  closeIcon: {
    width: BOX,
    height: BOX,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBar: {
    position: "absolute",
    width: BAR,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.text,
  },
  closeBarForward: {
    transform: [{ rotate: "45deg" }],
  },
  closeBarBackward: {
    transform: [{ rotate: "-45deg" }],
  },
});

export default CloseIcon;
