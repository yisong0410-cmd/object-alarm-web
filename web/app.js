import { COCO_LABELS, YoloDetector } from "./detector.js";
import { getNextAlarm, parseTime, WEEKDAYS } from "./schedule.js";

const elements = {
  weekdayOptions: document.getElementById("weekday-options"),
  alarmTime: document.getElementById("alarm-time"),
  objectPicker: document.getElementById("object-picker"),
  cameraPicker: document.getElementById("camera-picker"),
  cameraHelp: document.getElementById("camera-help"),
  alarmSoundPicker: document.getElementById("alarm-sound-picker"),
  previewAlarmSound: document.getElementById("preview-alarm-sound"),
  toggleAlarm: document.getElementById("toggle-alarm"),
  status: document.getElementById("status"),
  dialog: document.getElementById("ringing-dialog"),
  ringingInstruction: document.getElementById("ringing-instruction"),
  ringingStatus: document.getElementById("ringing-status"),
  elapsed: document.getElementById("elapsed"),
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
    this.stream = null;
    this.detector = new YoloDetector();
    this.detectTimer = null;
    this.elapsedTimer = null;
    this.ringingStartedAt = 0;
    this.audioContext = null;
    this.isRinging = false;
    this.isDetecting = false;
    this.alarmToneTimer = null;
    this._bind();
    this._renderOptions();
    this._renderSoundOptions();
    this._restoreState();
    this._renderCameraOptions();
    window.setInterval(() => this._checkAlarm(), 250);
  }

  _bind() {
    elements.toggleAlarm.addEventListener("click", () => this._toggleAlarm());
    elements.switchCamera.addEventListener("click", () => this._switchCamera());
    elements.previewAlarmSound.addEventListener(
      "click",
      () => this._previewAlarmSound(),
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

    COCO_LABELS.forEach((label, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = label;
      elements.objectPicker.append(option);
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
    if (saved.objectId !== undefined) {
      elements.objectPicker.value = String(saved.objectId);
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
    }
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
    elements.alarmSoundPicker.value = this.alarmSound;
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
      this.selectedItemId = Number(elements.objectPicker.value);
      this.selectedItemLabel = elements.objectPicker.selectedOptions[0].textContent;
      this.cameraFacingMode = elements.cameraPicker.value;
      this.alarmSound = elements.alarmSoundPicker.value;

      localStorage.setItem("object-alarm-settings", JSON.stringify({
        time: elements.alarmTime.value,
        objectId: this.selectedItemId,
        days: this.selectedDays,
        cameraFacingMode: this.cameraFacingMode,
        alarmSound: this.alarmSound,
      }));
      this._prepareAudio();
      this._setControlsEnabled(false);
      elements.toggleAlarm.textContent = "取消鬧鐘";
      elements.status.textContent =
        `鬧鐘已設定：每週${this.selectedDays.map((day) => WEEKDAYS[day - 1]).join("、")} ${elements.alarmTime.value}，掃描「${this.selectedItemLabel}」。`;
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
    elements.objectPicker.disabled = !enabled;
    elements.cameraPicker.disabled = !enabled;
    elements.alarmSoundPicker.disabled = !enabled;
    elements.previewAlarmSound.disabled = !enabled;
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
    this.ringingStartedAt = performance.now();
    elements.ringingInstruction.textContent =
      `請將「${this.selectedItemLabel}」放到攝影機前。`;
    elements.ringingStatus.textContent = "正在啟動攝影機與辨識…";
    elements.elapsed.textContent = "已經過 0 秒";
    elements.confirm.disabled = true;
    elements.dialog.showModal();
    this._startElapsedTimer();
    this._startAudio();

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
