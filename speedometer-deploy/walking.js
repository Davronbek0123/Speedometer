class DailyWalkLog {
  constructor(storageKey = "walk_daily_km_v1") {
    this.storageKey = storageKey;
    this.data = this.load();
  }

  getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) || "{}");
      return Object.fromEntries(Object.entries(saved || {}).filter(([date, entry]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) && entry &&
        Number.isFinite(entry.meters) && entry.meters >= 0 &&
        Number.isInteger(entry.steps) && entry.steps >= 0
      ));
    } catch {
      return {};
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.data));
    } catch {
      document.getElementById("walk-storage-notice").hidden = false;
    }
  }

  addStep(meters) {
    const key = this.getTodayKey();
    if (!this.data[key]) {
      this.data[key] = { meters: 0, steps: 0 };
    }
    this.data[key].meters += meters;
    this.data[key].steps += 1;
    this.save();
    return this.data[key];
  }

  resetToday() {
    const key = this.getTodayKey();
    delete this.data[key];
    this.save();
  }

  getTodayStats() {
    const key = this.getTodayKey();
    return this.data[key] || { meters: 0, steps: 0 };
  }

  getRows() {
    return Object.entries(this.data)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, info]) => ({
        date,
        km: (info.meters / 1000).toFixed(3),
        steps: info.steps,
      }));
  }
}

class PedestrianSensorTracker {
  constructor({ heightCm = 175, onStep, onStatus }) {
    this.setHeight(heightCm);
    this.onStep = onStep;
    this.onStatus = onStatus;

    this.running = false;
    this.lastMag = 0;
    this.prevDelta = 0;
    this.lastStepTime = 0;
    this.stepTimestamps = [];

    this.handleMotion = this.handleMotion.bind(this);
  }

  setHeight(heightCm) {
    const safeHeight = Math.max(120, Math.min(230, Number(heightCm) || 175));
    this.heightCm = safeHeight;
    this.baseStepLength = (safeHeight * 0.415) / 100;
  }

  start() {
    this.running = true;
    this.lastMag = 0;
    this.prevDelta = 0;
    this.lastStepTime = 0;
    this.stepTimestamps = [];
    window.addEventListener("devicemotion", this.handleMotion, { passive: true });
    this.onStatus?.("Sensor signali kutilmoqda…");
    this.signalTimeout = setTimeout(() => {
      this.onStatus?.("Sensor signali kelmadi. Saytni telefon brauzerida ochib, harakat ruxsatini tekshiring.");
    }, 4000);
  }

  stop() {
    this.running = false;
    clearTimeout(this.signalTimeout);
    this.signalTimeout = null;
    window.removeEventListener("devicemotion", this.handleMotion);
    this.onStatus?.("To'xtatilgan");
  }

  estimateStepLength(cadenceSpm) {
    if (cadenceSpm <= 0) return this.baseStepLength;
    const factor = Math.min(1.25, Math.max(0.82, 0.85 + (cadenceSpm - 80) * 0.003));
    return this.baseStepLength * factor;
  }

  handleMotion(event) {
    if (!this.running) return;

    const hasReading = (reading) => reading && [reading.x, reading.y, reading.z].every(Number.isFinite);
    const withoutGravity = hasReading(event.acceleration);
    const acc = withoutGravity ? event.acceleration : event.accelerationIncludingGravity;
    if (!hasReading(acc)) return;

    if (this.signalTimeout !== null) {
      clearTimeout(this.signalTimeout);
      this.signalTimeout = null;
      this.onStatus?.("Sensor faol");
    }

    const ax = acc.x || 0;
    const ay = acc.y || 0;
    const az = acc.z || 0;

    let mag = Math.sqrt(ax * ax + ay * ay + az * az);
    if (!withoutGravity) {
      mag = Math.abs(mag - 9.81);
    }

    const rot = event.rotationRate || {};
    const gx = rot.alpha || 0;
    const gy = rot.beta || 0;
    const gz = rot.gamma || 0;
    const gyroMag = Math.sqrt(gx * gx + gy * gy + gz * gz);

    const isRotationNoise = gyroMag > 260;

    const now = performance.now();
    const delta = mag - this.lastMag;
    const threshold = 1.35;
    const minIntervalMs = 300;

    if (
      !isRotationNoise &&
      this.prevDelta > 0 &&
      delta <= 0 &&
      this.lastMag > threshold &&
      now - this.lastStepTime > minIntervalMs
    ) {
      const elapsed = now - this.lastStepTime;
      const intervalSec = this.lastStepTime && elapsed <= 4000 ? elapsed / 1000 : 0.6;
      this.lastStepTime = now;

      this.stepTimestamps.push(now);
      this.stepTimestamps = this.stepTimestamps.filter((t) => now - t <= 6000);

      const cadenceSpm =
        this.stepTimestamps.length > 1
          ? ((this.stepTimestamps.length - 1) * 60000) / (now - this.stepTimestamps[0])
          : 60 / intervalSec;

      const stepMeters = this.estimateStepLength(cadenceSpm);
      const speedKmh = ((stepMeters / Math.max(0.25, intervalSec)) * 3.6).toFixed(1);

      this.onStep?.({
        stepMeters,
        speedKmh,
        gyroMag: Math.round(gyroMag),
      });
    }

    this.prevDelta = delta;
    this.lastMag = mag;
  }
}

const walkLog = new DailyWalkLog();
const stepsEl = document.getElementById("walk-steps");
const todayKmEl = document.getElementById("walk-today-km");
const speedEl = document.getElementById("walk-speed");
const statusEl = document.getElementById("sensor-status");
const tbodyEl = document.getElementById("daily-walk-tbody");
const heightInput = document.getElementById("height-input");
const walkEmpty = document.getElementById("walk-empty");
const walkTable = tbodyEl.closest("table");
const startWalkButton = document.getElementById("start-walk-btn");
const stopWalkButton = document.getElementById("stop-walk-btn");
let walkSession = 0;

function renderUI(speedKmh = "0.0", gyroMag = null) {
  const today = walkLog.getTodayStats();
  stepsEl.textContent = today.steps;
  todayKmEl.textContent = (today.meters / 1000).toFixed(3);
  speedEl.textContent = speedKmh;

  if (gyroMag !== null) {
    statusEl.textContent = `Faol (Gyro: ${gyroMag} deg/s)`;
  }

  const rows = walkLog.getRows();
  walkEmpty.hidden = rows.length > 0;
  walkTable.hidden = rows.length === 0;
  tbodyEl.replaceChildren();
  for (const row of rows) {
    const tableRow = tbodyEl.insertRow();
    for (const value of [row.date, row.km, row.steps]) {
      tableRow.insertCell().textContent = value;
    }
  }
}

const tracker = new PedestrianSensorTracker({
  heightCm: heightInput.value,
  onStep: ({ stepMeters, speedKmh, gyroMag }) => {
    walkLog.addStep(stepMeters);
    renderUI(speedKmh, gyroMag);
  },
  onStatus: (msg) => {
    statusEl.textContent = msg;
  },
});

setInterval(() => {
  if (tracker.running && performance.now() - tracker.lastStepTime > 4000) {
    speedEl.textContent = "0.0";
  }
}, 1000);

startWalkButton.addEventListener("click", async () => {
  if (!heightInput.reportValidity()) return;
  const motion = window.DeviceMotionEvent;
  if (!window.isSecureContext || !motion) {
    statusEl.textContent = "Harakat sensori ishlamayapti. Saytni telefon brauzerida HTTPS orqali oching.";
    return;
  }
  const currentWalk = ++walkSession;
  startWalkButton.disabled = true;
  stopWalkButton.disabled = false;
  try {
    if (typeof motion.requestPermission === "function" && await motion.requestPermission() !== "granted") {
      throw new Error("Motion permission denied");
    }
    if (currentWalk !== walkSession) return;
    tracker.setHeight(heightInput.value);
    tracker.start();
  } catch {
    if (currentWalk !== walkSession) return;
    startWalkButton.disabled = false;
    stopWalkButton.disabled = true;
    statusEl.textContent = "Harakat sensoriga ruxsat berilmadi. Saytni alohida brauzerda oching va ruxsatni tekshiring.";
  }
});

function stopWalking() {
  walkSession++;
  if (tracker.running || startWalkButton.disabled) tracker.stop();
  startWalkButton.disabled = false;
  stopWalkButton.disabled = true;
  renderUI();
}

stopWalkButton.addEventListener("click", stopWalking);
window.addEventListener("pagehide", stopWalking);

document.getElementById("reset-today-btn").addEventListener("click", () => {
  walkLog.resetToday();
  renderUI("0.0");
});

heightInput.addEventListener("change", () => {
  if (heightInput.validity.valid) tracker.setHeight(heightInput.value);
});

renderUI("0.0");
