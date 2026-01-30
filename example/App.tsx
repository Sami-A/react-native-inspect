import React from "react";
import { Button, SafeAreaView, Text, View } from "react-native";
import { InspectProvider, useInspect } from "react-native-inspect";

const Demo = () => {
  const { log, reportError } = useInspect();

  return (
    <SafeAreaView style={{ flex: 1, padding: 24 }}>
      <Text style={{ fontSize: 18, fontWeight: "600" }}>RN Inspect Example</Text>
      <View style={{ marginTop: 16 }}>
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
        <Button
          title="Fetch sample"
          onPress={() => fetch("https://jsonplaceholder.typicode.com/posts/1")}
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
