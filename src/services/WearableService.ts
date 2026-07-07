/**
 * WearableService
 * ---------------------------------------------------------------
 * Abstracts "where sensor samples come from" so the rest of the app
 * (and the WakeDetectionEngine) doesn't care whether data is:
 *
 *   - SIMULATED   -> for demo/dev without a physical device
 *   - BLE_DIRECT  -> raw Bluetooth LE Heart Rate Service (0x180D) +
 *                    a motion characteristic, for generic BLE bands
 *   - HEALTH_SDK  -> Apple HealthKit / Android Health Connect, which
 *                    is the realistic path for Apple Watch, Fitbit,
 *                    Garmin, Oura, Whoop, etc. (most of them don't
 *                    expose raw BLE HR to third-party apps directly;
 *                    you read processed data via their platform SDK
 *                    or REST API instead).
 *
 * Swap `mode` to change source. Only SIMULATED is implemented end to
 * end here; BLE_DIRECT and HEALTH_SDK are wired with the correct
 * shape/TODOs so a real device integration is a drop-in.
 */

import { SensorSample, SleepStage } from "./WakeDetectionEngine";

export type WearableMode = "simulated" | "ble_direct" | "health_sdk";

export type SampleListener = (sample: SensorSample) => void;

export interface ScenarioStep {
  atSeconds: number;
  heartRate: number;
  hrv?: number;
  motion?: number;
  sleepStage?: SleepStage;
}

/** A few canned demo scenarios so you can see both outcomes in the UI. */
export const DEMO_SCENARIOS: Record<string, ScenarioStep[]> = {
  "Still asleep at alarm time": [
    { atSeconds: 0, heartRate: 58, hrv: 60, motion: 0.02, sleepStage: "light" },
    { atSeconds: 30, heartRate: 57, hrv: 62, motion: 0.03, sleepStage: "light" },
    { atSeconds: 60, heartRate: 59, hrv: 58, motion: 0.02, sleepStage: "deep" },
    { atSeconds: 90, heartRate: 58, hrv: 61, motion: 0.04, sleepStage: "light" },
  ],
  "Naturally woke up before alarm": [
    { atSeconds: 0, heartRate: 58, hrv: 60, motion: 0.05, sleepStage: "light" },
    { atSeconds: 20, heartRate: 64, hrv: 52, motion: 0.2, sleepStage: "light" },
    { atSeconds: 40, heartRate: 72, hrv: 40, motion: 0.5, sleepStage: "awake" },
    { atSeconds: 60, heartRate: 76, hrv: 36, motion: 0.6, sleepStage: "awake" },
    { atSeconds: 90, heartRate: 78, hrv: 34, motion: 0.55, sleepStage: "awake" },
    { atSeconds: 120, heartRate: 77, hrv: 35, motion: 0.5, sleepStage: "awake" },
  ],
  "Woke briefly then fell back asleep": [
    { atSeconds: 0, heartRate: 58, hrv: 60, motion: 0.03, sleepStage: "light" },
    { atSeconds: 20, heartRate: 70, hrv: 45, motion: 0.45, sleepStage: "awake" },
    { atSeconds: 40, heartRate: 62, hrv: 55, motion: 0.1, sleepStage: "light" },
    { atSeconds: 60, heartRate: 57, hrv: 60, motion: 0.02, sleepStage: "deep" },
  ],
};

export class WearableService {
  private mode: WearableMode;
  private listeners: SampleListener[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(mode: WearableMode = "simulated") {
    this.mode = mode;
  }

  onSample(listener: SampleListener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(sample: SensorSample) {
    this.listeners.forEach((l) => l(sample));
  }

  /** Connect to a data source. For BLE/Health SDK this is where real pairing happens. */
  async connect(): Promise<void> {
    switch (this.mode) {
      case "simulated":
        return; // nothing to connect to
      case "ble_direct":
        // TODO: real implementation with react-native-ble-plx, e.g.:
        //
        // import { BleManager } from "react-native-ble-plx";
        // const manager = new BleManager();
        // const device = await manager.connectToDevice(deviceId);
        // await device.discoverAllServicesAndCharacteristics();
        // device.monitorCharacteristicForService(
        //   "180D", // Heart Rate Service
        //   "2A37", // Heart Rate Measurement characteristic
        //   (error, characteristic) => {
        //     if (characteristic?.value) {
        //       const hr = decodeHeartRateMeasurement(characteristic.value);
        //       this.emit({ timestamp: Date.now(), heartRate: hr });
        //     }
        //   }
        // );
        throw new Error("BLE_DIRECT mode requires a physical device + react-native-ble-plx wiring.");
      case "health_sdk":
        // TODO: real implementation via HealthKit (iOS) / Health Connect (Android),
        // or vendor REST APIs (Fitbit Web API, Oura API v2, Garmin Health API).
        // These typically require OAuth and give you periodic/near-real-time HR,
        // HRV, and sleep-stage data rather than a raw BLE stream.
        throw new Error("HEALTH_SDK mode requires platform SDK integration (HealthKit / Health Connect).");
    }
  }

  disconnect() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * Plays back a canned scenario in real time (or fast-forwarded), useful
   * for demoing the wake-detection engine without a physical wearable.
   */
  playScenario(scenarioName: keyof typeof DEMO_SCENARIOS, speedMultiplier = 8) {
    const steps = DEMO_SCENARIOS[scenarioName];
    if (!steps) throw new Error(`Unknown scenario: ${scenarioName}`);
    this.disconnect();

    const start = Date.now();
    let stepIndex = 0;

    this.timer = setInterval(() => {
      const elapsedSeconds = ((Date.now() - start) / 1000) * speedMultiplier;
      // Interpolate/emit whichever step we've reached
      while (stepIndex < steps.length && steps[stepIndex].atSeconds <= elapsedSeconds) {
        const step = steps[stepIndex];
        this.emit({
          timestamp: Date.now(),
          heartRate: step.heartRate,
          hrv: step.hrv,
          motion: step.motion,
          sleepStage: step.sleepStage,
        });
        stepIndex += 1;
      }
      if (stepIndex >= steps.length) {
        this.disconnect();
      }
    }, 250);
  }

  /** Simple continuous "still sleeping" noise generator, for a live idle demo. */
  simulateIdleSleep(baseline = 58) {
    this.disconnect();
    this.timer = setInterval(() => {
      const jitter = (Math.random() - 0.5) * 3;
      this.emit({
        timestamp: Date.now(),
        heartRate: Math.round(baseline + jitter),
        hrv: 58 + Math.random() * 6,
        motion: Math.random() * 0.05,
        sleepStage: "light",
      });
    }, 1000);
  }
}
