import React from "react";
import { Button, SafeAreaView, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { InspectProvider, useInspect } from "react-native-inspect";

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
    <SafeAreaView
      style={{ flex: 1, paddingHorizontal: 24, paddingVertical: 36 }}
    >
      <Text style={{ fontSize: 18, fontWeight: "600" }}>
        RN Inspect Example
      </Text>
      <View style={{ marginTop: 16 }}>
        <Button
          title="Fetch sample"
          onPress={() => fetch("https://jsonplaceholder.typicode.com/posts/1")}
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
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <InspectProvider enabled>
      <Demo />
    </InspectProvider>
  );
}
