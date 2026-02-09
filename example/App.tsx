import React from "react";
import {
  Pressable,
  SafeAreaView,
  Text,
  View,
  StyleSheet,
  StatusBar,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { InspectProvider, useInspect } from "react-native-inspect";

const Button = ({ title, onPress }: { title: string; onPress: () => void }) => {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
    >
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
};

const CONTAINER_COLOR = "#f8f4ec";

const Demo = () => {
  const { log, reportError, bubbleVisible, toggleBubble } = useInspect();
  const handleSeedStorage = async () => {
    const timestamp = new Date().toISOString();
    const payload = {
      id: Math.floor(Math.random() * 1000),
      updatedAt: timestamp,
    };

    try {
      await AsyncStorage.setItem("inspect:example:timestamp", timestamp);
      await AsyncStorage.setItem(
        "inspect:example:payload",
        JSON.stringify(payload),
      );
      log("Seeded AsyncStorage", payload);
    } catch (error) {
      reportError(error);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={CONTAINER_COLOR} />
      <View style={styles.container}>
        <Text style={{ fontSize: 18, fontWeight: "600" }}>
          RN Inspect Example
        </Text>
        <View style={{ marginTop: 16 }}>
          <Button
            onPress={() => fetch("https://jsonplaceholder.typicode.com/posts/1")}
            title="Fetch sample"
          />
        </View>
        <View style={{ marginTop: 12 }}>
          <Button
            title="Trigger log"
            onPress={() => log("Example log", { at: Date.now() })}
          />
        </View>
        <View style={{ marginTop: 12 }}>
          <Button
            title="Trigger error"
            onPress={() => reportError(new Error("Example error"))}
          />
        </View>

        <View style={{ marginTop: 12 }}>
          <Button title="Seed storage" onPress={handleSeedStorage} />
        </View>
        <View style={{ marginTop: 12 }}>
          <Button
            title={bubbleVisible ? "Hide bubble" : "Show bubble"}
            onPress={toggleBubble}
          />
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: CONTAINER_COLOR,
  },
  container: {
    flex: 1,
    backgroundColor: CONTAINER_COLOR,
    paddingHorizontal: 24,
    paddingVertical: 36,
  },
  button: {
    borderRadius: 5,
    padding: 12,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderBottomWidth:4,
    borderColor: "#888888",
    alignItems: "center",
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonText: {
    color: "#222222",
    fontSize: 16,
    fontWeight: "600",
  },
});

export default function App() {
  return (
    <InspectProvider enabled>
      <Demo />
    </InspectProvider>
  );
}
