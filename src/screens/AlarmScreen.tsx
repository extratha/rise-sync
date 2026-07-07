import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  SafeAreaView,
} from "react-native";
import { useAlarm } from "../context/AlarmContext";

function formatTime(d: Date) {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const statusCopy: Record<string, { label: string; color: string }> = {
  idle: { label: "No alarm armed", color: "#8A8FA3" },
  armed: { label: "Arming…", color: "#8A8FA3" },
  monitoring: { label: "Monitoring wearable signals", color: "#7C5CFC" },
  ringing: { label: "RINGING", color: "#FF5D5D" },
  suppressed: { label: "Skipped — you were already awake", color: "#3DDC97" },
  dismissed: { label: "Dismissed", color: "#8A8FA3" },
};

export default function AlarmScreen() {
  const {
    alarmTime,
    status,
    decision,
    wearableConnected,
    scenarioNames,
    selectedScenario,
    setSelectedScenario,
    armAlarm,
    disarmAlarm,
    dismissRinging,
  } = useAlarm();

  const info = statusCopy[status];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.appName}>RiseSync</Text>
        <Text style={styles.subtitle}>Smart alarm that knows when you're already up</Text>

        <View style={styles.clockCard}>
          <Text style={styles.clockLabel}>Alarm time</Text>
          <Text style={styles.clockTime}>{formatTime(alarmTime)}</Text>
        </View>

        <View style={[styles.statusPill, { borderColor: info.color }]}>
          <View style={[styles.dot, { backgroundColor: info.color }]} />
          <Text style={[styles.statusText, { color: info.color }]}>{info.label}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Wearable</Text>
          <Text style={styles.cardBody}>
            {wearableConnected ? "Connected (simulated data feed)" : "Not connected"}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Demo scenario</Text>
          <Text style={styles.cardHint}>
            Pick what the wearable "experiences" tonight, then arm the alarm to watch the
            detection engine decide in real time.
          </Text>
          <View style={styles.scenarioRow}>
            {scenarioNames.map((name) => (
              <Pressable
                key={name}
                onPress={() => setSelectedScenario(name)}
                style={[
                  styles.scenarioChip,
                  selectedScenario === name && styles.scenarioChipActive,
                ]}
                disabled={status === "monitoring" || status === "ringing"}
              >
                <Text
                  style={[
                    styles.scenarioChipText,
                    selectedScenario === name && styles.scenarioChipTextActive,
                  ]}
                >
                  {name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {decision && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Wake Detection Engine</Text>
            <View style={styles.metricsRow}>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>
                  {decision.currentHr ? decision.currentHr.toFixed(0) : "--"}
                </Text>
                <Text style={styles.metricLabel}>HR (bpm)</Text>
              </View>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>
                  {decision.baselineHr ? decision.baselineHr.toFixed(0) : "--"}
                </Text>
                <Text style={styles.metricLabel}>Baseline</Text>
              </View>
              <View style={styles.metric}>
                <Text style={styles.metricValue}>{(decision.confidence * 100).toFixed(0)}%</Text>
                <Text style={styles.metricLabel}>Awake confidence</Text>
              </View>
            </View>
            <View style={styles.reasonsBox}>
              {decision.reasons.map((r, i) => (
                <Text key={i} style={styles.reasonText}>
                  • {r}
                </Text>
              ))}
            </View>
          </View>
        )}

        <View style={styles.actions}>
          {status === "idle" || status === "dismissed" || status === "suppressed" ? (
            <Pressable style={styles.primaryButton} onPress={armAlarm}>
              <Text style={styles.primaryButtonText}>Arm alarm (run demo)</Text>
            </Pressable>
          ) : status === "ringing" ? (
            <Pressable style={styles.dangerButton} onPress={dismissRinging}>
              <Text style={styles.primaryButtonText}>Dismiss alarm</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.secondaryButton} onPress={disarmAlarm}>
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </Pressable>
          )}
        </View>

        <Text style={styles.footNote}>
          This build simulates wearable data for demo purposes. See README for how to wire up
          a real device via BLE Heart Rate Service or HealthKit / Health Connect.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0F1226" },
  container: { padding: 20, paddingBottom: 60 },
  appName: { fontSize: 30, fontWeight: "800", color: "#FFFFFF", marginTop: 8 },
  subtitle: { color: "#8A8FA3", marginTop: 4, marginBottom: 20 },
  clockCard: {
    backgroundColor: "#171B34",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    marginBottom: 16,
  },
  clockLabel: { color: "#8A8FA3", marginBottom: 6 },
  clockTime: { color: "#FFFFFF", fontSize: 48, fontWeight: "700" },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 20,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  statusText: { fontWeight: "600" },
  card: {
    backgroundColor: "#171B34",
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: { color: "#FFFFFF", fontWeight: "700", fontSize: 15, marginBottom: 6 },
  cardBody: { color: "#C6C9D8" },
  cardHint: { color: "#8A8FA3", fontSize: 13, marginBottom: 10 },
  scenarioRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  scenarioChip: {
    borderWidth: 1,
    borderColor: "#2C3156",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    marginBottom: 8,
  },
  scenarioChipActive: { backgroundColor: "#7C5CFC", borderColor: "#7C5CFC" },
  scenarioChipText: { color: "#C6C9D8", fontSize: 12 },
  scenarioChipTextActive: { color: "#FFFFFF", fontWeight: "700" },
  metricsRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  metric: { alignItems: "center", flex: 1 },
  metricValue: { color: "#FFFFFF", fontSize: 22, fontWeight: "700" },
  metricLabel: { color: "#8A8FA3", fontSize: 12, marginTop: 2 },
  reasonsBox: { borderTopWidth: 1, borderTopColor: "#2C3156", paddingTop: 10, gap: 4 },
  reasonText: { color: "#C6C9D8", fontSize: 12 },
  actions: { marginTop: 8, marginBottom: 20 },
  primaryButton: {
    backgroundColor: "#7C5CFC",
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  primaryButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  dangerButton: {
    backgroundColor: "#FF5D5D",
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: "#2C3156",
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  secondaryButtonText: { color: "#C6C9D8", fontWeight: "600" },
  footNote: { color: "#565B7A", fontSize: 11, textAlign: "center", marginTop: 10 },
});
