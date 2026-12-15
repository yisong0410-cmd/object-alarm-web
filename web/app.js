import { COCO_LABELS, YoloDetector } from "./detector.js";
import { pickRandomObjectIds, randomInt } from "./random.js";
import { getNextAlarm, parseTime, WEEKDAYS } from "./schedule.js";

const elements = {
  weekdayOptions: document.getElementById("weekday-options"),
  alarmTime: document.getElementById("alarm-time"),
  cameraPicker: document.getElementById("camera-picker"),
  cameraHelp: document.getElementById("camera-help"),
  alarmSoundPicker: document.getElementById("alarm-sound-picker"),
  previewAlarmSound: document.getElementById("preview-alarm-sound"),
  customAlarmFile: document.getElementById("custom-alarm-file"),
  customSoundHelp: document.getElementById("custom-sound-help"),
  toggleAlarm: document.getElementById("toggle-alarm"),
  status: document.getElementById("status"),
  dialog: document.getElementById("ringing-dialog"),
  ringingInstruction: document.getElementById("ringing-instruction"),
  ringingStatus: document.getElementById("ringing-status"),
  elapsed: document.getElementById("elapsed"),
  drawPanel: document.getElementById("draw-panel"),
  drawWheel: document.getElementById("draw-wheel"),
  wheelLabels: document.getElementById("wheel-labels"),
  drawResult: document.getElementById("draw-result"),
  confirmDraw: document.getElementById("confirm-draw"),
  cameraStage: document.getElementById("camera-stage"),
  preview: document.getElementById("camera-preview"),
  switchCamera: document.getElementById("switch-camera"),
  confirm: document.getElementById("confirm-alarm"),
  confettiLayer: document.getElementById("confetti-layer"),
};

const ALARM_SOUNDS = {
  classic: {
    label: "經典提醒",
    frequencies: [880, 880, 880],
    duration: 0.45,
    gap: 0.28,
  },
  gentle: {
    label: "柔和鈴聲",
    frequencies: [523, 659, 784],
    duration: 0.38,
    gap: 0.18,
  },
  energetic: {
    label: "活力警報",
    frequencies: [880, 660, 880, 660],
    duration: 0.22,
    gap: 0.12,
  },
};

class AlarmWebApp {
  constructor() {
    this.scheduledAt = null;
    this.selectedDays = [];
    this.selectedItemId = 0;
    this.selectedItemLabel = "";
    this.cameraFacingMode = "user";
    this.alarmSound = "classic";
    this.customSoundName = "";
    this.customSoundAudio = null;
    this.customSoundUrl = "";
    this.stream = null;
    this.detector = new YoloDetector();
    this.detectTimer = null;
    this.elapsedTimer = null;
    this.ringingStartedAt = 0;
    this.audioContext = null;
    this.isRinging = false;
    this.isDetecting = false;
    this.alarmToneTimer = null;
    this._drawnItemId = null;
    this._bind();
    this._renderOptions();
    this._renderSoundOptions();
    this._restoreState();
    this._renderCameraOptions();
    this._restoreCustomSound();
    window.setInterval(() => this._checkAlarm(), 250);
  }

  _bind() {
    elements.toggleAlarm.addEventListener("click", () => this._toggleAlarm());
    elements.switchCamera.addEventListener("click", () => this._switchCamera());
    elements.previewAlarmSound.addEventListener(
      "click",
      () => this._previewAlarmSound(),
    );
    elements.confirmDraw.addEventListener("click", () => this._confirmDraw());
    elements.customAlarmFile.addEventListener(
      "change",
      (event) => this._handleCustomSoundUpload(event),
    );
    elements.confirm.addEventListener("click", () => this._confirmAlarm());
    elements.dialog.addEventListener("cancel", (event) => event.preventDefault());
  }

  _renderOptions() {
    WEEKDAYS.forEach((label, index) => {
      const option = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(index + 1);
      checkbox.checked = true;
      option.append(checkbox, label);
      elements.weekdayOptions.append(option);
    });

  }

  _restoreState() {
    const saved = JSON.parse(localStorage.getItem("object-alarm-settings") || "{}");
    if (saved.time) {
      elements.alarmTime.value = saved.time;
    } else {
      const next = new Date(Date.now() + 60000);
      elements.alarmTime.value =
        `${String(next.getHours()).padStart(2, "0")}:${String(next.getMinutes()).padStart(2, "0")}`;
    }
    if (saved.days && saved.days.length) {
      [...elements.weekdayOptions.querySelectorAll("input")].forEach((checkbox) => {
        checkbox.checked = saved.days.includes(Number(checkbox.value));
      });
    }
    if (saved.cameraFacingMode === "environment") {
      this.cameraFacingMode = "environment";
      elements.cameraPicker.value = "environment";
    }
    if (ALARM_SOUNDS[saved.alarmSound]) {
      this.alarmSound = saved.alarmSound;
    } else if (saved.alarmSound === "custom") {
      this.alarmSound = "custom";
    }
    this.customSoundName = saved.customSoundName || "";
    elements.alarmSoundPicker.value = this.alarmSound;
  }

  _renderCameraOptions() {
    const options = [
      { value: "user", label: "前置鏡頭" },
      { value: "environment", label: "後置鏡頭" },
    ];
    elements.cameraPicker.replaceChildren();
    options.forEach((optionData) => {
      const option = document.createElement("option");
      option.value = optionData.value;
      option.textContent = optionData.label;
      elements.cameraPicker.append(option);
    });
    elements.cameraPicker.value = this.cameraFacingMode;
  }

  _renderSoundOptions() {
    Object.entries(ALARM_SOUNDS).forEach(([value, preset]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = preset.label;
      elements.alarmSoundPicker.append(option);
    });
    const customOption = document.createElement("option");
    customOption.value = "custom";
    customOption.textContent = "自訂上傳";
    elements.alarmSoundPicker.append(customOption);
    elements.alarmSoundPicker.value = this.alarmSound;
  }

  _updateCustomSoundOptionLabel() {
    const customOption = [...elements.alarmSoundPicker.options]
      .find((option) => option.value === "custom");
    if (customOption) {
      customOption.textContent = this.customSoundName
        ? `自訂上傳：${this.customSoundName}`
        : "自訂上傳";
    }
  }

  async _openCustomSoundDB() {
    if (!globalThis.indexedDB) {
      throw new Error("此瀏覽器不支援自訂音效儲存。");
    }
    return new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open("object-alarm-sounds", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("sounds");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async _saveCustomSoundBlob(blob) {
    const database = await this._openCustomSoundDB();
    const transaction = database.transaction("sounds", "readwrite");
    transaction.objectStore("sounds").put(blob, "alarm");
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }

  async _loadCustomSoundBlob() {
    const database = await this._openCustomSoundDB();
    const transaction = database.transaction("sounds", "readonly");
    const request = transaction.objectStore("sounds").get("alarm");
    const blob = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return blob;
  }

  _setCustomSoundBlob(blob) {
    if (this.customSoundUrl) {
      URL.revokeObjectURL(this.customSoundUrl);
    }
    this.customSoundUrl = URL.createObjectURL(blob);
    this.customSoundAudio = new Audio(this.customSoundUrl);
    this.customSoundAudio.preload = "auto";
    this.customSoundAudio.loop = true;
  }

  async _restoreCustomSound() {
    try {
      const blob = await this._loadCustomSoundBlob();
      if (blob) {
        this._setCustomSoundBlob(blob);
        elements.customSoundHelp.textContent =
          `已載入：${this.customSoundName || "自訂音效"}`;
      }
      this._updateCustomSoundOptionLabel();
    } catch (error) {
      elements.customSoundHelp.textContent =
        `自訂音效暫時無法載入：${error.message}`;
    }
  }

  async _ensureCustomSound() {
    if (this.customSoundAudio) {
      return;
    }
    const blob = await this._loadCustomSoundBlob();
    if (!blob) {
      throw new Error("尚未上傳自訂音效。");
    }
    this._setCustomSoundBlob(blob);
  }

  async _handleCustomSoundUpload(event) {
    const file = event.target.files[0];
    if (!file) {
      return;
    }
    const allowedExtension = /\.(mp3|m4a|wav)$/i.test(file.name);
    if (!file.type.startsWith("audio/") && !allowedExtension) {
      elements.customSoundHelp.textContent = "請上傳 MP3、M4A 或 WAV 音效。";
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      elements.customSoundHelp.textContent = "音效檔案不能超過 15 MB。";
      return;
    }

    try {
      await this._saveCustomSoundBlob(file);
      this._setCustomSoundBlob(file);
      this.customSoundName = file.name;
      this.alarmSound = "custom";
      elements.alarmSoundPicker.value = "custom";
      this._updateCustomSoundOptionLabel();
      elements.customSoundHelp.textContent =
        `已儲存：${this.customSoundName}`;
      const saved = JSON.parse(
        localStorage.getItem("object-alarm-settings") || "{}",
      );
      saved.alarmSound = "custom";
      saved.customSoundName = this.customSoundName;
      localStorage.setItem("object-alarm-settings", JSON.stringify(saved));
    } catch (error) {
      elements.customSoundHelp.textContent =
        `自訂音效儲存失敗：${error.message}`;
    }
  }

  _toggleAlarm() {
    if (this.scheduledAt) {
      this._cancelAlarm();
      return;
    }

    try {
      parseTime(elements.alarmTime.value);
      this.selectedDays = [...elements.weekdayOptions.querySelectorAll("input:checked")]
        .map((input) => Number(input.value));
      if (!this.selectedDays.length) {
        throw new Error("請至少勾選一個星期。");
      }
      this.scheduledAt = getNextAlarm(
        this.selectedDays,
        elements.alarmTime.value,
      );
      this.cameraFacingMode = elements.cameraPicker.value;
      this.alarmSound = elements.alarmSoundPicker.value;

      localStorage.setItem("object-alarm-settings", JSON.stringify({
        time: elements.alarmTime.value,
        days: this.selectedDays,
        cameraFacingMode: this.cameraFacingMode,
        alarmSound: this.alarmSound,
        customSoundName: this.customSoundName,
      }));
      this._prepareAudio();
      this._setControlsEnabled(false);
      elements.toggleAlarm.textContent = "取消鬧鐘";
      elements.status.textContent =
        `鬧鐘已設定：每週${this.selectedDays.map((day) => WEEKDAYS[day - 1]).join("、")} ${elements.alarmTime.value}，響鈴後將隨機抽選掃描物品。`;
    } catch (error) {
      elements.status.textContent = error.message;
    }
  }

  _cancelAlarm() {
    this.scheduledAt = null;
    this._setControlsEnabled(true);
    elements.toggleAlarm.textContent = "設定鬧鐘";
    elements.status.textContent = "鬧鐘已取消。";
  }

  _setControlsEnabled(enabled) {
    elements.alarmTime.disabled = !enabled;
    elements.cameraPicker.disabled = !enabled;
    elements.alarmSoundPicker.disabled = !enabled;
    elements.previewAlarmSound.disabled = !enabled;
    elements.customAlarmFile.disabled = !enabled;
    elements.weekdayOptions.querySelectorAll("input").forEach((checkbox) => {
      checkbox.disabled = !enabled;
    });
  }

  _checkAlarm() {
    if (!this.scheduledAt || this.isRinging || new Date() < this.scheduledAt) {
      return;
    }
    this.scheduledAt = getNextAlarm(
      this.selectedDays,
      elements.alarmTime.value,
    );
    this._startRinging();
  }

  async _startRinging() {
    this.isRinging = true;
    this.ringingStartedAt = 0;
    this._drawnItemId = null;
    elements.ringingInstruction.textContent =
      "鬧鐘響起！先抽選今天要掃描的物品。";
    elements.ringingStatus.textContent = "轉盤抽選中…";
    elements.elapsed.textContent = "計時尚未開始";
    elements.drawResult.textContent = "轉盤抽選中…";
    elements.confirmDraw.disabled = true;
    elements.drawPanel.hidden = false;
    elements.cameraStage.hidden = true;
    elements.confirm.disabled = true;
    elements.dialog.showModal();
    this._startAudio().catch((error) => {
      elements.ringingStatus.textContent = `鬧鈴音效無法播放：${error.message}`;
    });
    this._startObjectDraw();
  }

  async _startObjectDraw() {
    const candidates = pickRandomObjectIds();
    const selectedIndex = randomInt(candidates.length);
    const selectedId = candidates[selectedIndex];
    const colors = [
      "#4f46e5", "#db2777", "#ea580c", "#0891b2", "#16a34a", "#7c3aed",
      "#dc2626", "#0284c7", "#65a30d", "#c026d3", "#ca8a04", "#0d9488",
    ];
    const segmentSize = 360 / candidates.length;
    const gradientStops = colors.map((color, index) =>
      `${color} ${index * segmentSize}deg ${(index + 1) * segmentSize}deg`
    ).join(", ");
    elements.drawWheel.style.background =
      `conic-gradient(from -${segmentSize / 2}deg, ${gradientStops})`;
    elements.wheelLabels.replaceChildren();

    candidates.forEach((itemId, index) => {
      const label = document.createElement("span");
      label.className = "wheel-label";
      label.textContent = COCO_LABELS[itemId];
      const angle = index * segmentSize;
      label.style.transform =
        `rotate(${angle}deg) translateY(-106px) rotate(${-angle}deg)`;
      elements.wheelLabels.append(label);
    });

    elements.drawWheel.style.transition = "none";
    elements.drawWheel.style.transform = "rotate(0deg)";
    elements.drawWheel.offsetHeight;
    elements.drawWheel.style.transition =
      "transform 3.2s cubic-bezier(0.12, 0.72, 0.12, 1)";
    const finalRotation = 6 * 360 - selectedIndex * segmentSize;
    elements.drawWheel.style.transform = `rotate(${finalRotation}deg)`;

    window.setTimeout(() => {
      this._drawnItemId = selectedId;
      elements.drawResult.textContent =
        `抽到「${COCO_LABELS[selectedId]}」！`;
      elements.ringingStatus.textContent =
        "抽選完成，請確認物品後開始計時。";
      elements.confirmDraw.disabled = false;
    }, 3300);
  }

  _confirmDraw() {
    if (this._drawnItemId === null) {
      return;
    }
    this.selectedItemId = this._drawnItemId;
    this.selectedItemLabel = COCO_LABELS[this.selectedItemId];
    elements.drawPanel.hidden = true;
    elements.cameraStage.hidden = false;
    elements.ringingInstruction.textContent =
      `請將「${this.selectedItemLabel}」放到攝影機前。`;
    elements.ringingStatus.textContent = "計時開始，正在啟動攝影機與辨識…";
    this.ringingStartedAt = performance.now();
    this._startElapsedTimer();
    this._beginDetection();
  }

  async _beginDetection() {
    try {
      await this._openCamera();
      elements.ringingStatus.textContent = "攝影機已開啟，正在載入 YOLO 模型…";
      await this.detector.load();
      elements.ringingStatus.textContent = "辨識中，請將物品放到攝影機前。";
      this.detectTimer = window.setInterval(() => this._detectOnce(), 350);
    } catch (error) {
      this._showError(error.message);
    }
  }

  async _openCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: this.cameraFacingMode },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
      audio: false,
    });
    this._applyPreviewMirror();
    elements.preview.srcObject = this.stream;
    await elements.preview.play();
  }

  async _switchCamera() {
    const nextFacingMode =
      this.cameraFacingMode === "user" ? "environment" : "user";
    this.cameraFacingMode = nextFacingMode;
    elements.cameraPicker.value = nextFacingMode;
    this._saveCameraFacingMode();
    elements.ringingStatus.textContent =
      nextFacingMode === "user" ? "正在切換至前置鏡頭…" : "正在切換至後置鏡頭…";
    try {
      await this._openCamera();
      elements.ringingStatus.textContent =
        nextFacingMode === "user" ? "目前使用前置鏡頭。" : "目前使用後置鏡頭。";
    } catch (error) {
      this.cameraFacingMode =
        nextFacingMode === "user" ? "environment" : "user";
      elements.cameraPicker.value = this.cameraFacingMode;
      this._applyPreviewMirror();
      elements.ringingStatus.textContent = `切換鏡頭失敗：${error.message}`;
    }
  }

  _applyPreviewMirror() {
    elements.preview.classList.toggle(
      "front-camera",
      this.cameraFacingMode === "user",
    );
  }

  _saveCameraFacingMode() {
    const saved = JSON.parse(
      localStorage.getItem("object-alarm-settings") || "{}",
    );
    saved.cameraFacingMode = this.cameraFacingMode;
    localStorage.setItem("object-alarm-settings", JSON.stringify(saved));
  }

  async _detectOnce() {
    if (!this.isRinging || this.isDetecting) {
      return;
    }
    this.isDetecting = true;
    try {
      const found = await this.detector.detect(elements.preview, this.selectedItemId);
      if (found.length) {
        await this._onDetected();
      }
    } catch (error) {
      this._showError(error.message);
    } finally {
      this.isDetecting = false;
    }
  }

  async _onDetected() {
    window.clearInterval(this.detectTimer);
    this.detectTimer = null;
    this.isRinging = false;
    await this._stopAudio();
    window.clearInterval(this.elapsedTimer);
    const seconds = Math.floor((performance.now() - this.ringingStartedAt) / 1000);
    elements.ringingStatus.textContent =
      `已辨識到「${this.selectedItemLabel}」，鬧鐘已關閉。`;
    elements.elapsed.textContent = `你花了 ${seconds} 秒關掉鬧鐘`;
    elements.confirm.disabled = false;
    elements.dialog.classList.add("celebrating");
    elements.ringingInstruction.textContent = "掃描成功！太棒了！";
    this._launchConfetti();
    this._playSuccessSound();
  }

  _showError(message) {
    window.clearInterval(this.detectTimer);
    this.detectTimer = null;
    this.isRinging = false;
    this._stopAudio();
    window.clearInterval(this.elapsedTimer);
    elements.ringingStatus.textContent = `辨識無法啟動：${message}`;
    elements.confirm.disabled = false;
  }

  _confirmAlarm() {
    this._stopCamera();
    elements.dialog.close();
    elements.dialog.classList.remove("celebrating");
    elements.confettiLayer.replaceChildren();
    elements.toggleAlarm.textContent = "取消鬧鐘";
    this._setControlsEnabled(false);
    elements.status.textContent =
      `鬧鐘已設定：下一次會在勾選的星期 ${elements.alarmTime.value} 響起。`;
  }

  _stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    elements.preview.srcObject = null;
  }

  _startElapsedTimer() {
    window.clearInterval(this.elapsedTimer);
    this.elapsedTimer = window.setInterval(() => {
      const seconds = Math.floor((performance.now() - this.ringingStartedAt) / 1000);
      elements.elapsed.textContent = `已經過 ${seconds} 秒`;
    }, 1000);
  }

  _createAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }
    this.audioContext = this.audioContext || new AudioContextClass();
    return this.audioContext;
  }

  async _prepareAudio() {
    const context = this._createAudioContext();
    if (context && context.state === "suspended") {
      await context.resume();
    }
  }

  async _startAudio() {
    if (this.alarmSound === "custom") {
      await this._ensureCustomSound();
      this.customSoundAudio.loop = true;
      this.customSoundAudio.currentTime = 0;
      await this.customSoundAudio.play();
      return;
    }
    const context = this._createAudioContext();
    if (!context) {
      return;
    }
    this.audioContext = context;
    if (this.audioContext.state === "suspended") {
      await this.audioContext.resume();
    }
    const preset = ALARM_SOUNDS[this.alarmSound] || ALARM_SOUNDS.classic;
    let noteIndex = 0;
    const playTone = () => {
      if (!this.isRinging || !this.audioContext) {
        return;
      }
      const oscillator = this.audioContext.createOscillator();
      const gain = this.audioContext.createGain();
      oscillator.frequency.value = preset.frequencies[noteIndex % preset.frequencies.length];
      noteIndex += 1;
      gain.gain.setValueAtTime(0.12, this.audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        this.audioContext.currentTime + preset.duration,
      );
      oscillator.connect(gain).connect(this.audioContext.destination);
      oscillator.start();
      oscillator.stop(this.audioContext.currentTime + preset.duration + 0.05);
      this.alarmToneTimer = window.setTimeout(
        playTone,
        (preset.duration + preset.gap) * 1000,
      );
    };
    playTone();
  }

  async _previewAlarmSound() {
    if (elements.alarmSoundPicker.value === "custom") {
      try {
        await this._ensureCustomSound();
        this.customSoundAudio.loop = false;
        this.customSoundAudio.currentTime = 0;
        await this.customSoundAudio.play();
        this.customSoundAudio.onended = () => {
          this.customSoundAudio.loop = true;
        };
      } catch (error) {
        elements.customSoundHelp.textContent =
          `無法試聽自訂音效：${error.message}`;
      }
      return;
    }
    const context = this._createAudioContext();
    if (!context) {
      return;
    }
    if (context.state === "suspended") {
      await context.resume();
    }
    const preset = ALARM_SOUNDS[elements.alarmSoundPicker.value];
    this._playNotes(preset.frequencies, preset.duration, preset.gap);
  }

  async _playSuccessSound() {
    const context = this._createAudioContext();
    if (!context) {
      return;
    }
    if (context.state === "suspended") {
      await context.resume();
    }
    this._playNotes([523, 659, 784, 1046], 0.28, 0.08);
  }

  _playNotes(frequencies, duration, gap) {
    const context = this.audioContext;
    if (!context) {
      return;
    }
    frequencies.forEach((frequency, index) => {
      const startAt = context.currentTime + index * (duration + gap);
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.16, startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + duration + 0.05);
    });
  }

  _launchConfetti() {
    elements.confettiLayer.replaceChildren();
    const colors = ["#facc15", "#fb7185", "#34d399", "#60a5fa", "#a78bfa"];
    for (let index = 0; index < 90; index += 1) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[index % colors.length];
      piece.style.setProperty("--duration", `${2.4 + Math.random() * 1.8}s`);
      piece.style.setProperty("--delay", `${Math.random() * 0.55}s`);
      piece.style.setProperty("--drift", `${-90 + Math.random() * 180}px`);
      elements.confettiLayer.append(piece);
    }
    window.setTimeout(() => elements.confettiLayer.replaceChildren(), 4800);
  }

  async _stopAudio() {
    if (this.customSoundAudio) {
      this.customSoundAudio.pause();
      this.customSoundAudio.currentTime = 0;
      this.customSoundAudio.loop = true;
    }
    if (this.alarmToneTimer !== null) {
      window.clearTimeout(this.alarmToneTimer);
      this.alarmToneTimer = null;
    }
    if (this.audioContext && this.audioContext.state === "running") {
      await this.audioContext.suspend();
    }
  }
}

new AlarmWebApp();
