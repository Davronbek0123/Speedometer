const speedLimit = 60;
let timer = null;
let watchId = null;
let session = 0;

let audioContext = null;
let soundEnabled = true;
let soundTimeout = null;
let activeTone = null;

function prepareAudio() {
    if (!soundEnabled) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    const help = document.getElementById("soundHelp");
    if (!Audio) {
        help.textContent = "Bu brauzer ovozli signalni qo‘llamaydi. Vizual ogohlantirish ishlaydi.";
        return;
    }
    try {
        if (!audioContext) audioContext = new Audio();
        const currentSession = session;
        audioContext.resume().then(() => {
            if (currentSession !== session || !soundEnabled) return;
            help.textContent = audioContext.state === "running"
                ? "60 km/soatdan boshlab qisqa signal takrorlanadi. Qurilma ovozini yoqing."
                : "Ovoz bloklangan. Ovozli signal tugmasini qayta yoqing va qurilma ovozini tekshiring.";
            startWarningSound();
        }).catch(() => {
            help.textContent = "Ovoz bloklangan. Ovozli signal tugmasini qayta yoqing va qurilma ovozini tekshiring.";
        });
    } catch {
        help.textContent = "Ovoz ishga tushmadi. Vizual ogohlantirish ishlaydi.";
    }
}

function stopWarningSound() {
    clearTimeout(soundTimeout);
    soundTimeout = null;
    if (activeTone) {
        activeTone.stop();
        activeTone.disconnect();
        activeTone = null;
    }
}

function startWarningSound() {
    if (!soundEnabled || !audioContext || audioContext.state !== "running" ||
        !document.body.classList.contains("warning") || soundTimeout !== null) return;
    try {
        const tone = audioContext.createOscillator();
        const volume = audioContext.createGain();
        const now = audioContext.currentTime;
        tone.type = "sine";
        tone.frequency.setValueAtTime(880, now);
        volume.gain.setValueAtTime(0, now);
        volume.gain.linearRampToValueAtTime(0.16, now + 0.02);
        volume.gain.setValueAtTime(0.16, now + 0.18);
        volume.gain.linearRampToValueAtTime(0, now + 0.25);
        tone.connect(volume);
        volume.connect(audioContext.destination);
        activeTone = tone;
        tone.onended = () => {
            tone.disconnect();
            volume.disconnect();
            if (activeTone === tone) activeTone = null;
        };
        tone.start(now);
        tone.stop(now + 0.26);
        soundTimeout = setTimeout(() => {
            soundTimeout = null;
            startWarningSound();
        }, 2200);
    } catch {
        stopWarningSound();
        document.getElementById("soundHelp").textContent = "Ovoz ishga tushmadi. Vizual ogohlantirish ishlaydi.";
    }
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    const button = document.getElementById("soundToggle");
    button.textContent = soundEnabled ? "Ovozli signal: yoqilgan" : "Ovozli signal: o‘chirilgan";
    button.setAttribute("aria-pressed", String(soundEnabled));
    if (soundEnabled) prepareAudio();
    else {
        stopWarningSound();
        document.getElementById("soundHelp").textContent = "Ovoz o‘chirilgan. Vizual ogohlantirish ishlaydi.";
    }
}

function clearWarning() {
    document.body.classList.remove("warning", "danger");
    stopWarningSound();
}

function clearTracking() {
    session++;
    if (timer !== null) clearInterval(timer);
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    timer = null;
    watchId = null;
    clearWarning();
    document.getElementById("permissionStatus").textContent = "";
}

function stopTracking() {
    clearTracking();
    document.getElementById("speedDisplay").textContent = "— km/h";
    document.getElementById("statusText").textContent = "Kuzatuv to‘xtatildi";
}

function updateSpeedUI(speedKmh, simulated = false) {
    document.getElementById("speedDisplay").innerText = speedKmh + " km/h";
    let body = document.body;
    let statusText = document.getElementById("statusText");

    if (speedKmh >= speedLimit) {
        body.classList.add("warning");
        body.classList.toggle("danger", speedKmh >= 80);
        document.getElementById("warningMessage").textContent = speedKmh >= 80
            ? "80 km/soat chegarasiga yetdi. Tezlikni kamaytiring!"
            : "60 km/soat chegarasiga yetdi. Sekinlashing!";
        startWarningSound();
        statusText.textContent = `${simulated ? "Simulyatsiya · " : ""}Diqqat: tezlik chegarasiga yetdi (${speedKmh} km/h)`;
    } else {
        clearWarning();
        statusText.textContent = simulated ? "Simulyatsiya · Holat: me’yorda" : "GPS · Holat: me’yorda";
    }
}

function showPermissionHelp(message) {
    document.getElementById("statusText").textContent = message;
    document.getElementById("permissionHelp").open = true;
}

function checkPermission(currentSession) {
    const label = document.getElementById("permissionStatus");
    label.textContent = "";
    if (!navigator.permissions || !navigator.permissions.query) return;
    try {
        navigator.permissions.query({ name: "geolocation" }).then((permission) => {
            if (currentSession !== session) return;
            const messages = {
                granted: "Brauzerning joylashuv ruxsati: berilgan. Qurilma lokatsiyasi ham yoqilgan bo‘lishi kerak.",
                prompt: "Brauzer ruxsat so‘rasa, «Ruxsat berish»ni tanlang.",
                denied: "Brauzer joylashuvga kirishni bloklagan. Quyidagi ruxsat sozlamalarini tekshiring."
            };
            label.textContent = messages[permission.state] || "";
        }).catch(() => {});
    } catch {
    }
}

function startGPS() {
    clearTracking();
    prepareAudio();
    const currentSession = session;
    const status = document.getElementById("statusText");
    const display = document.getElementById("speedDisplay");
    display.textContent = "— km/h";
    if (!window.isSecureContext) {
        showPermissionHelp("GPS uchun sahifani HTTPS orqali oching. Quyidagi havoladan foydalaning.");
        return;
    }
    if (!("geolocation" in navigator)) {
        status.textContent = "Bu brauzer geolokatsiyani qo‘llab-quvvatlamaydi. Boshqa brauzer yoki simulyatsiyadan foydalaning.";
        return;
    }
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (policy && typeof policy.allowsFeature === "function" && !policy.allowsFeature("geolocation")) {
        showPermissionHelp("Bu oynada GPS brauzer siyosati tomonidan bloklangan. Quyidagi havola orqali saytni alohida brauzer oynasida oching.");
        return;
    }
    checkPermission(currentSession);
    status.textContent = "GPS signali kutilmoqda… Joylashuvga ruxsat bering.";
    try {
        watchId = navigator.geolocation.watchPosition(
            (position) => {
                if (currentSession !== session) return;
                const speedMs = position.coords.speed;
                if (typeof speedMs !== "number" || !Number.isFinite(speedMs) || speedMs < 0) {
                    clearWarning();
                    display.textContent = "— km/h";
                    status.textContent = "Joylashuv olindi, lekin qurilma tezlikni bermayapti. Harakat paytida qayta tekshiring yoki simulyatsiyadan foydalaning.";
                    return;
                }
                updateSpeedUI(Math.round(speedMs * 3.6));
            },
            (error) => {
                if (currentSession !== session) return;
                clearWarning();
                display.textContent = "— km/h";
                const messages = {
                    1: "Joylashuvga ruxsat berilmagan. Brauzerning sayt sozlamalarida joylashuv ruxsatini va qurilmadagi joylashuv xizmatini yoqing, so‘ng GPS tugmasini qayta bosing. Ichki oynada ishlamasa, saytni alohida brauzer oynasida oching.",
                    2: "Joylashuvni aniqlab bo‘lmadi. Qurilmada joylashuv xizmatini yoqing va ochiq joyga chiqing. GPS signalini kutish davom etmoqda.",
                    3: "GPS signali belgilangan vaqtda olinmadi. Ochiq joyga chiqing. Kuzatuv davom etmoqda; GPS tugmasi bilan qayta urinishingiz ham mumkin."
                };
                if (error.code === 1) {
                    clearTracking();
                    document.getElementById("permissionHelp").open = true;
                }
                status.textContent = messages[error.code] || "GPS xatosi yuz berdi. GPS tugmasi bilan qayta urinib ko‘ring.";
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
        );
    } catch {
        clearTracking();
        showPermissionHelp("Brauzer GPS so‘rovini blokladi. Saytni HTTPS orqali alohida brauzer oynasida oching va quyidagi joylashuv ruxsatlarini tekshiring.");
    }
}

function startSimulation() {
    clearTracking();
    prepareAudio();
    const currentSession = session;
    let simulatedSpeed = 20;
    updateSpeedUI(simulatedSpeed, true);
    let increasing = true;

    timer = setInterval(() => {
        if (currentSession !== session) return;
        if (increasing) {
            simulatedSpeed += Math.floor(Math.random() * 8) + 2;
            if (simulatedSpeed >= 95) increasing = false;
        } else {
            simulatedSpeed -= Math.floor(Math.random() * 8) + 2;
            if (simulatedSpeed <= 20) increasing = true;
        }
        updateSpeedUI(simulatedSpeed, true);
    }, 1500);
}
window.addEventListener("pagehide", clearTracking);
