# RiseSync

A smart alarm (React Native / Expo) that pairs with a wearable and skips the
alarm if it detects you're already awake — instead of blaring in your ear
after you've already gotten up.

## Why this is hard (and how it's solved here)

There's no single sensor that says "awake." `WakeDetectionEngine`
(`src/services/WakeDetectionEngine.ts`) combines multiple signals into a
confidence score:

| Signal | What it tells us | Weight |
|---|---|---|
| Heart rate vs. rolling sleep baseline | HR typically rises 10–20% on waking (cortisol/sympathetic activation) | high |
| Wearable's own sleep-stage classifier (if exposed) | Direct "awake" label from HealthKit/Health Connect/Oura/etc. | high |
| Sustained motion (accelerometer variance) | Near-zero during sleep, sustained movement = awake or getting up | medium |
| HRV drop | Autonomic nervous system shift on waking | low (supporting signal) |

The engine requires the "awake-like" state to be **sustained** for a
configurable window (default 60s) before suppressing the alarm, to avoid
false positives from a single restless movement or a brief HR spike during
REM sleep.

## Project structure

```
App.tsx                          — app entry
src/context/AlarmContext.tsx     — alarm state machine (idle → monitoring → ringing/suppressed)
src/services/WakeDetectionEngine.ts — the decision algorithm (pure logic, fully unit-testable)
src/services/WearableService.ts  — data source abstraction (simulated / BLE / Health SDK)
src/screens/AlarmScreen.tsx      — UI: arm alarm, watch live signals, see why it did/didn't fire
```

## Running the demo

This prototype ships with a **simulated wearable** so you can see the whole
flow without pairing a real device:

```bash
npm install
npm start
```

Then pick a demo scenario in the app ("Still asleep at alarm time",
"Naturally woke up before alarm", "Woke briefly then fell back asleep") and
tap **Arm alarm** to watch the engine evaluate signals live and decide
whether to ring or suppress.

## Wiring up a real wearable

`WearableService` has two real integration modes stubbed out with the
correct shape:

### 1. Direct BLE (generic bands/straps)
Most BLE heart-rate straps (Polar H10, many cheap fitness bands) broadcast
the standard **Bluetooth Heart Rate Service** (`0x180D`) with characteristic
`0x2A37`. Use `react-native-ble-plx` (already in `package.json`):

```ts
const device = await manager.connectToDevice(deviceId);
await device.discoverAllServicesAndCharacteristics();
device.monitorCharacteristicForService("180D", "2A37", (error, characteristic) => {
  // decode and feed into WakeDetectionEngine.addSample(...)
});
```

Raw accelerometer data for motion is much less standardized over BLE and
usually vendor-specific — most consumer wearables don't expose it directly.

### 2. Platform Health SDKs (Apple Watch, Fitbit, Garmin, Oura, Whoop)
Realistically, most popular wearables don't give third-party apps raw BLE
access to their proprietary HR/motion pipeline. Instead you read their
**already-processed** data:

- **Apple Watch** → HealthKit (`HKQuantityTypeIdentifierHeartRate`,
  `HKCategoryTypeIdentifierSleepAnalysis`) via `expo-health` or a native
  module.
- **Android wearables** → Health Connect API.
- **Fitbit** → Fitbit Web API (OAuth2, intraday HR + sleep stages).
- **Oura** → Oura API v2 (readiness, HR, HRV, sleep stages).
- **Garmin** → Garmin Health API.

These give you HR, HRV, and often a **sleep stage classification already
computed for you**, which is exactly the strongest signal the engine uses.

### Notifications & background execution
Because iOS/Android both restrict background BLE scanning and timers, a
production build needs:
- `expo-notifications` for the actual alarm-firing notification (already
  wired in `AlarmContext`)
- A background task (e.g. `expo-task-manager` + a foreground service on
  Android, or a HealthKit background delivery observer on iOS) to keep
  evaluating sensor data while the phone is locked
- A native alarm audio loop that can play even in silent mode /
  Do-Not-Disturb, similar to how stock alarm apps do it

## Tuning the algorithm

All thresholds live in `DEFAULT_CONFIG` in `WakeDetectionEngine.ts`:

```ts
{
  hrDeltaThreshold: 0.15,      // 15% HR rise above baseline
  motionThreshold: 0.35,       // normalized motion variance
  sustainedSeconds: 60,        // how long the signal must hold
  baselineWindowSeconds: 1200, // 20 min rolling baseline
  confidenceThreshold: 0.7,    // 70% confidence to suppress
}
```

## Next steps for a production build

1. Real device pairing UI (BLE scan/select or Health SDK OAuth flow)
2. Persist alarms + settings with `AsyncStorage` (dependency already added)
3. Background task scheduling so monitoring survives app kill/lock screen
4. Snooze flow, multiple alarms, per-day repeat schedule
5. On-device logging of decisions for the user to review/correct (helps
   tune thresholds per-person over time)
