import React from "react";
import { StatusBar } from "expo-status-bar";
import { AlarmProvider } from "./src/context/AlarmContext";
import AlarmScreen from "./src/screens/AlarmScreen";

export default function App() {
  return (
    <AlarmProvider>
      <StatusBar style="light" />
      <AlarmScreen />
    </AlarmProvider>
  );
}
