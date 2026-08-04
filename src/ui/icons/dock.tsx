import React from "react";
import { View, StyleSheet } from "react-native";
import { colors } from "../styles";

const SIZE = 12;
// Only two borders are drawn, so the ink is an L in the box's lower-right, not
// something centred on the box. Rotated into a chevron it ends up a half-height
// off centre — above the middle pointing up, below it pointing down — which is
// what threw it out of line with the close icon beside it. The rotated L is
// SIZE*√2 across and half that tall, so shifting by a quarter of the diagonal
// puts the ink back on the box's centre. translateY is listed first so it
// applies in unrotated screen space, the same order as CSS.
const INK_OFFSET = (SIZE * Math.SQRT2) / 4;

const DockIcon = ({ position }: { position: "top" | "bottom" }) => {
  const isBottom = position === "bottom";
  return (
    <View style={styles.dockIcon}>
      <View
        style={[
          styles.dockChevron,
          {
            transform: [
              { translateY: isBottom ? INK_OFFSET : -INK_OFFSET },
              { rotate: isBottom ? "-135deg" : "45deg" },
            ],
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  // Wide enough for the rotated chevron (SIZE * √2), so the box and the ink are
  // the same rectangle and the row's gap is the gap you actually see.
  dockIcon: {
    width: Math.ceil(SIZE * Math.SQRT2),
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  dockChevron: {
    width: SIZE,
    height: SIZE,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.text,
  },
});

export default DockIcon;
