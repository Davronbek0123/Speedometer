const transportMode = document.getElementById("transport-mode");
const pedestrianMode = document.getElementById("pedestrian-mode");
const transportSection = document.getElementById("transport-section");
const pedestrianSection = document.getElementById("pedestrian-section");

function setMode(walking) {
  if (walking === !pedestrianSection.hidden) return;
  if (walking) stopTracking();
  else stopWalking();
  transportSection.hidden = walking;
  pedestrianSection.hidden = !walking;
  transportMode.setAttribute("aria-pressed", String(!walking));
  pedestrianMode.setAttribute("aria-pressed", String(walking));
}

transportMode.addEventListener("click", () => setMode(false));
pedestrianMode.addEventListener("click", () => setMode(true));
document.getElementById("start-gps-btn").addEventListener("click", startGPS);
document.getElementById("stop-gps-btn").addEventListener("click", stopTracking);
document.getElementById("simulation-btn").addEventListener("click", startSimulation);
document.getElementById("soundToggle").addEventListener("click", toggleSound);

const installButton = document.getElementById("install-btn");
const installHelp = document.getElementById("install-help");
const standalone = window.matchMedia("(display-mode: standalone)");
let pendingInstall;

function setInstallHelp(visible) {
  installHelp.hidden = !visible;
  installButton.setAttribute("aria-expanded", String(visible));
}

function hideInstall() {
  pendingInstall = null;
  installButton.hidden = true;
  setInstallHelp(false);
}

if (standalone.matches || navigator.standalone) hideInstall();

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  pendingInstall = event;
});

installButton.addEventListener("click", async () => {
  if (!pendingInstall) {
    setInstallHelp(installHelp.hidden);
    return;
  }
  const prompt = pendingInstall;
  pendingInstall = null;
  setInstallHelp(false);
  try {
    const { outcome } = await prompt.prompt();
    if (outcome === "accepted") hideInstall();
  } catch {
    setInstallHelp(true);
  }
});

window.addEventListener("appinstalled", hideInstall);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("Ilovani oflayn ishlashga tayyorlab bo‘lmadi:", error);
    });
  });
}
