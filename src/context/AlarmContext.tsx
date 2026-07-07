import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import * as Notifications from "expo-notifications";
import { Audio } from "expo-av";
import {
  WakeDetectionEngine,
  WakeDecision,
  DEFAULT_CONFIG,
} from "../services/WakeDetectionEngine";
import { WearableService, DEMO_SCENARIOS } from "../services/WearableService";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type AlarmStatus = "idle" | "armed" | "monitoring" | "ringing" | "suppressed" | "dismissed";

interface AlarmContextValue {
  alarmTime: Date;
  setAlarmTime: (d: Date) => void;
  status: AlarmStatus;
  decision: WakeDecision | null;
  wearableConnected: boolean;
  scenarioNames: string[];
  selectedScenario: string;
  setSelectedScenario: (s: string) => void;
  armAlarm: () => void;
  disarmAlarm: () => void;
  dismissRinging: () => void;
  monitorWindowMinutes: number;
  setMonitorWindowMinutes: (n: number) => void;
}

const AlarmContext = createContext<AlarmContextValue | null>(null);

export const AlarmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [alarmTime, setAlarmTime] = useState<Date>(() => {
    const d = new Date();
    d.setSeconds(0, 0);
    d.setMinutes(d.getMinutes() + 1); // default: 1 min from now, handy for demoing
    return d;
  });
  const [status, setStatus] = useState<AlarmStatus>("idle");
  const [decision, setDecision] = useState<WakeDecision | null>(null);
  const [wearableConnected, setWearableConnected] = useState(false);
  const [selectedScenario, setSelectedScenario] = useState<string>(Object.keys(DEMO_SCENARIOS)[0]);
  const [monitorWindowMinutes, setMonitorWindowMinutes] = useState(10);

  const engineRef = useRef<WakeDetectionEngine>(new WakeDetectionEngine());
  const wearableRef = useRef<WearableService>(new WearableService("simulated"));
  const soundRef = useRef<Audio.Sound | null>(null);
  const monitorTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const evalInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const alarmTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsub = wearableRef.current.onSample((sample) => {
      engineRef.current.addSample(sample);
    });
    return unsub;
  }, []);

  const clearTimers = useCallback(() => {
    if (monitorTimeout.current) clearTimeout(monitorTimeout.current);
    if (evalInterval.current) clearInterval(evalInterval.current);
    if (alarmTimeout.current) clearTimeout(alarmTimeout.current);
  }, []);

  const playAlarmSound = useCallback(async () => {
    try {
      const { sound } = await Audio.Sound.createAsync(
        require("../../assets/alarm.mp3"),
        { isLooping: true, volume: 1.0 }
      );
      soundRef.current = sound;
      await sound.playAsync();
    } catch (e) {
      // Asset may not exist in prototype; fail silently and rely on system notification sound.
      console.warn("Alarm sound asset missing - add assets/alarm.mp3 for real audio playback.", e);
    }
  }, []);

  const stopAlarmSound = useCallback(async () => {
    if (soundRef.current) {
      await soundRef.current.stopAsync().catch(() => {});
      await soundRef.current.unloadAsync().catch(() => {});
      soundRef.current = null;
    }
  }, []);

  const fireAlarm = useCallback(async () => {
    setStatus("ringing");
    await Notifications.scheduleNotificationAsync({
      content: { title: "Wake up!", body: "Your alarm is ringing." },
      trigger: null,
    });
    await playAlarmSound();
  }, [playAlarmSound]);

  const suppressAlarm = useCallback((finalDecision: WakeDecision) => {
    setStatus("suppressed");
    setDecision(finalDecision);
    Notifications.scheduleNotificationAsync({
      content: {
        title: "Alarm skipped — you're already up",
        body: finalDecision.reasons[0] ?? "Wake signal detected before alarm time.",
      },
      trigger: null,
    });
  }, []);

  const armAlarm = useCallback(() => {
    clearTimers();
    engineRef.current.reset();
    setStatus("armed");
    setDecision(null);

    wearableRef.current.playScenario(
      selectedScenario as keyof typeof DEMO_SCENARIOS,
      // Speed up playback so monitoring window completes quickly in the demo;
      // in production this would be 1x realtime against a real wearable.
      12
    );
    setWearableConnected(true);
    setStatus("monitoring");

    // Start periodic evaluation of the wake engine
    evalInterval.current = setInterval(() => {
      const d = engineRef.current.evaluate();
      setDecision(d);
      if (d.isAwake && status !== "ringing") {
        suppressAlarm(d);
        clearTimers();
      }
    }, 1000);

    // Simulated alarm-time trigger: fires after monitorWindowMinutes worth of
    // (accelerated) scenario playback. In the real app this timeout would be
    // `alarmTime - now`.
    const demoAlarmDelayMs = 8000; // condensed for demo purposes
    alarmTimeout.current = setTimeout(() => {
      const d = engineRef.current.evaluate();
      if (d.isAwake) {
        suppressAlarm(d);
      } else {
        fireAlarm();
      }
      clearTimers();
    }, demoAlarmDelayMs);
  }, [clearTimers, fireAlarm, selectedScenario, status, suppressAlarm]);

  const disarmAlarm = useCallback(() => {
    clearTimers();
    wearableRef.current.disconnect();
    setWearableConnected(false);
    setStatus("idle");
    setDecision(null);
    stopAlarmSound();
  }, [clearTimers, stopAlarmSound]);

  const dismissRinging = useCallback(() => {
    stopAlarmSound();
    setStatus("dismissed");
    wearableRef.current.disconnect();
    setWearableConnected(false);
  }, [stopAlarmSound]);

  useEffect(() => {
    return () => {
      clearTimers();
      wearableRef.current.disconnect();
    };
  }, [clearTimers]);

  return (
    <AlarmContext.Provider
      value={{
        alarmTime,
        setAlarmTime,
        status,
        decision,
        wearableConnected,
        scenarioNames: Object.keys(DEMO_SCENARIOS),
        selectedScenario,
        setSelectedScenario,
        armAlarm,
        disarmAlarm,
        dismissRinging,
        monitorWindowMinutes,
        setMonitorWindowMinutes,
      }}
    >
      {children}
    </AlarmContext.Provider>
  );
};

export function useAlarm() {
  const ctx = useContext(AlarmContext);
  if (!ctx) throw new Error("useAlarm must be used within AlarmProvider");
  return ctx;
}
