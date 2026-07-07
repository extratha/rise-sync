/**
 * WakeDetectionEngine
 * ---------------------------------------------------------------
 * Decides, in real time, whether the user is already awake so the
 * alarm can be suppressed instead of firing unnecessarily.
 *
 * Signals used (in order of weight):
 *   1. Heart rate (HR) delta vs. rolling sleep baseline
 *   2. Motion / accelerometer variance (sustained movement)
 *   3. Heart rate variability (HRV) drop
 *   4. Sleep stage classification (if the wearable SDK exposes it,
 *      e.g. HealthKit / Health Connect / Oura / Whoop)
 *
 * This is intentionally a rule-based, explainable model rather than
 * a black-box classifier, so users can trust + tune it, and so it
 * degrades gracefully when only partial sensor data is available
 * (e.g. HR-only device with no accelerometer).
 */

export type SleepStage = "awake" | "rem" | "light" | "deep" | "unknown";

export interface SensorSample {
  timestamp: number; // ms epoch
  heartRate?: number; // bpm
  hrv?: number; // ms (rMSSD-like metric)
  motion?: number; // 0-1 normalized accelerometer variance
  sleepStage?: SleepStage; // from wearable's own algorithm, if available
}

export interface WakeDetectionConfig {
  /** HR must exceed baseline by this fraction to count as a wake signal, e.g. 0.15 = 15% */
  hrDeltaThreshold: number;
  /** Motion variance threshold (0-1) sustained to count as "moving" */
  motionThreshold: number;
  /** Seconds motion/HR elevation must be sustained before declaring "awake" */
  sustainedSeconds: number;
  /** Rolling window (seconds) used to compute the sleeping HR baseline */
  baselineWindowSeconds: number;
  /** Minimum confidence (0-1) required to suppress the alarm */
  confidenceThreshold: number;
}

export const DEFAULT_CONFIG: WakeDetectionConfig = {
  hrDeltaThreshold: 0.15,
  motionThreshold: 0.35,
  sustainedSeconds: 60,
  baselineWindowSeconds: 20 * 60,
  confidenceThreshold: 0.7,
};

export interface WakeDecision {
  isAwake: boolean;
  confidence: number; // 0-1
  reasons: string[];
  baselineHr: number | null;
  currentHr: number | null;
}

export class WakeDetectionEngine {
  private samples: SensorSample[] = [];
  private config: WakeDetectionConfig;
  private sustainedSince: number | null = null;

  constructor(config: Partial<WakeDetectionConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Feed a new sensor sample from the wearable into the engine. */
  addSample(sample: SensorSample) {
    this.samples.push(sample);
    // Keep only what we need: baseline window + a little headroom
    const cutoff = sample.timestamp - this.config.baselineWindowSeconds * 1000 * 2;
    this.samples = this.samples.filter((s) => s.timestamp >= cutoff);
  }

  private computeBaselineHr(now: number): number | null {
    const windowStart = now - this.config.baselineWindowSeconds * 1000;
    const inWindow = this.samples.filter(
      (s) => s.timestamp >= windowStart && s.timestamp <= now && typeof s.heartRate === "number"
    );
    if (inWindow.length < 3) return null;
    const sum = inWindow.reduce((acc, s) => acc + (s.heartRate ?? 0), 0);
    return sum / inWindow.length;
  }

  private recentMotion(now: number, seconds: number): number {
    const windowStart = now - seconds * 1000;
    const inWindow = this.samples.filter(
      (s) => s.timestamp >= windowStart && s.timestamp <= now && typeof s.motion === "number"
    );
    if (inWindow.length === 0) return 0;
    return inWindow.reduce((acc, s) => acc + (s.motion ?? 0), 0) / inWindow.length;
  }

  /** Evaluate the latest state and produce a wake/asleep decision. */
  evaluate(now: number = Date.now()): WakeDecision {
    const reasons: string[] = [];
    const latest = [...this.samples].reverse().find((s) => s.timestamp <= now);
    const baselineHr = this.computeBaselineHr(now);
    const currentHr = latest?.heartRate ?? null;

    let score = 0;
    let maxScore = 0;

    // Signal 1: sleep stage reported directly by wearable SDK (strongest signal)
    if (latest?.sleepStage) {
      maxScore += 3;
      if (latest.sleepStage === "awake") {
        score += 3;
        reasons.push("Wearable's own sleep-stage classifier reports 'awake'.");
      } else {
        reasons.push(`Wearable reports sleep stage: ${latest.sleepStage}.`);
      }
    }

    // Signal 2: HR delta vs baseline
    if (baselineHr && currentHr) {
      maxScore += 3;
      const delta = (currentHr - baselineHr) / baselineHr;
      if (delta >= this.config.hrDeltaThreshold) {
        score += 3;
        reasons.push(
          `Heart rate ${currentHr.toFixed(0)} bpm is ${(delta * 100).toFixed(
            0
          )}% above sleep baseline ${baselineHr.toFixed(0)} bpm.`
        );
      } else {
        reasons.push(`Heart rate close to baseline (${currentHr.toFixed(0)} vs ${baselineHr.toFixed(0)} bpm).`);
      }
    }

    // Signal 3: sustained motion
    const motionAvg = this.recentMotion(now, this.config.sustainedSeconds);
    maxScore += 2;
    if (motionAvg >= this.config.motionThreshold) {
      score += 2;
      reasons.push(`Sustained motion detected (avg ${(motionAvg * 100).toFixed(0)}% of ${this.config.sustainedSeconds}s window).`);
    } else {
      reasons.push("No sustained motion detected.");
    }

    // Signal 4: HRV drop (optional signal, smaller weight)
    const latestHrv = latest?.hrv;
    const baselineHrvSamples = this.samples.filter((s) => typeof s.hrv === "number");
    if (latestHrv && baselineHrvSamples.length >= 3) {
      const baselineHrv =
        baselineHrvSamples.reduce((acc, s) => acc + (s.hrv ?? 0), 0) / baselineHrvSamples.length;
      maxScore += 1;
      if (latestHrv < baselineHrv * 0.8) {
        score += 1;
        reasons.push("HRV dropped noticeably from its resting-sleep average.");
      }
    }

    const confidence = maxScore > 0 ? score / maxScore : 0;

    // Require the "awake-like" state to be sustained, not a single noisy spike
    const isTransientlyAwake = confidence >= this.config.confidenceThreshold;
    if (isTransientlyAwake) {
      if (this.sustainedSince === null) this.sustainedSince = now;
    } else {
      this.sustainedSince = null;
    }
    const sustainedFor = this.sustainedSince ? (now - this.sustainedSince) / 1000 : 0;
    const isAwake = isTransientlyAwake && sustainedFor >= this.config.sustainedSeconds;

    if (isTransientlyAwake && !isAwake) {
      reasons.push(
        `Wake signal detected but only sustained for ${sustainedFor.toFixed(0)}s (needs ${this.config.sustainedSeconds}s).`
      );
    }

    return { isAwake, confidence, reasons, baselineHr, currentHr };
  }

  reset() {
    this.samples = [];
    this.sustainedSince = null;
  }
}
