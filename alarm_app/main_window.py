from datetime import datetime, time

from PySide6.QtCore import QDateTime, QTime, Qt, QThread, QTimer
from PySide6.QtGui import QCloseEvent
from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QComboBox,
    QFrame,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QMenu,
    QMessageBox,
    QPushButton,
    QSystemTrayIcon,
    QStyle,
    QToolButton,
    QVBoxLayout,
    QWidget,
    QTimeEdit,
)

from alarm_app.alarm_sound import AlarmSoundWorker
from alarm_app.detector import ObjectDetectionWorker, enumerate_camera_indices
from alarm_app.localization import load_locale
from alarm_app.ringing_window import AlarmRingingWindow
from alarm_app.schedule import next_weekly_datetime


class AlarmWindow(QMainWindow):
    def __init__(self) -> None:
        super().__init__()
        self.locale = load_locale()
        self._scheduled_at: QDateTime | None = None
        self._selected_days: set[int] = set()
        self._alarm_time: time | None = None
        self._selected_item_id: int | None = None
        self._selected_item_label = ""
        self._selected_camera_index = 0
        self._ringing = False
        self._quit_requested = False
        self._detector_thread: QThread | None = None
        self._detector_worker: ObjectDetectionWorker | None = None
        self._sound_thread: QThread | None = None
        self._sound_worker: AlarmSoundWorker | None = None
        self._ringing_window: AlarmRingingWindow | None = None

        self.setWindowTitle(self.locale["app_title"])
        self.setMinimumSize(560, 500)
        self._build_ui()
        self._create_tray_icon()

        self._clock = QTimer(self)
        self._clock.timeout.connect(self._check_alarm)
        QTimer.singleShot(0, self._refresh_cameras)

    def _build_ui(self) -> None:
        central = QWidget(self)
        layout = QVBoxLayout(central)

        layout.addWidget(QLabel(self.locale["weekday_label"]))
        weekday_layout = QHBoxLayout()
        self._weekday_checkboxes: list[QCheckBox] = []
        for day_index, day_label in enumerate(self.locale["weekdays"], start=1):
            checkbox = QCheckBox(day_label)
            checkbox.setChecked(True)
            weekday_layout.addWidget(checkbox)
            self._weekday_checkboxes.append(checkbox)
        layout.addLayout(weekday_layout)

        layout.addWidget(QLabel(self.locale["alarm_time_label"]))
        self.time_picker = QTimeEdit(QTime.currentTime().addSecs(60))
        self.time_picker.setDisplayFormat("HH:mm")
        layout.addWidget(self.time_picker)

        layout.addWidget(QLabel(self.locale["object_label"]))
        self.object_picker = QComboBox()
        for class_id, label in enumerate(self.locale["coco_classes"]):
            self.object_picker.addItem(label, class_id)
        layout.addWidget(self.object_picker)

        self._camera_settings_button = QToolButton()
        self._camera_settings_button.setText(self.locale["camera_settings"])
        self._camera_settings_button.setCheckable(True)
        self._camera_settings_button.setToolButtonStyle(
            Qt.ToolButtonStyle.ToolButtonTextBesideIcon
        )
        self._camera_settings_button.setArrowType(Qt.ArrowType.RightArrow)
        self._camera_settings_button.toggled.connect(
            self._toggle_camera_settings
        )
        layout.addWidget(self._camera_settings_button)

        self._camera_settings_frame = QFrame()
        camera_layout = QHBoxLayout(self._camera_settings_frame)
        camera_layout.addWidget(QLabel(self.locale["camera_label"]))
        self.camera_picker = QComboBox()
        camera_layout.addWidget(self.camera_picker, 1)
        self._camera_refresh_button = QPushButton(self.locale["camera_refresh"])
        self._camera_refresh_button.clicked.connect(self._refresh_cameras)
        camera_layout.addWidget(self._camera_refresh_button)
        self._camera_settings_frame.setVisible(False)
        layout.addWidget(self._camera_settings_frame)

        self.alarm_button = QPushButton(self.locale["set_alarm"])
        self.alarm_button.clicked.connect(self._toggle_alarm)
        layout.addWidget(self.alarm_button)

        self.status_label = QLabel(self.locale["ready"])
        self.status_label.setWordWrap(True)
        layout.addWidget(self.status_label)
        layout.addStretch()

        self.setCentralWidget(central)

    def _toggle_camera_settings(self, checked: bool) -> None:
        self._camera_settings_frame.setVisible(checked)
        self._camera_settings_button.setArrowType(
            Qt.ArrowType.DownArrow if checked else Qt.ArrowType.RightArrow
        )

    def _refresh_cameras(self) -> None:
        current_index = self.camera_picker.currentData()
        indices = enumerate_camera_indices()
        self.camera_picker.clear()
        if not indices:
            indices = [0]
        for index in indices:
            self.camera_picker.addItem(
                self.locale["camera_option"].format(index=index),
                index,
            )
        if current_index in indices:
            self.camera_picker.setCurrentIndex(indices.index(current_index))
        elif indices:
            self.camera_picker.setCurrentIndex(0)

    def _create_tray_icon(self) -> None:
        self.tray = QSystemTrayIcon(
            self.style().standardIcon(QStyle.StandardPixmap.SP_ComputerIcon), self
        )
        self.tray.setToolTip(self.locale["app_title"])
        menu = QMenu(self)
        menu.addAction(self.locale["open_window"], self.show_window)
        menu.addAction(self.locale["exit"], self._quit_app)
        self.tray.setContextMenu(menu)
        self.tray.activated.connect(self._tray_activated)
        self._tray_available = QSystemTrayIcon.isSystemTrayAvailable()
        if self._tray_available:
            self.tray.show()

    def _tray_activated(self, reason: QSystemTrayIcon.ActivationReason) -> None:
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            self.show_window()

    def show_window(self) -> None:
        self.show()
        self.raise_()
        self.activateWindow()

    def _toggle_alarm(self) -> None:
        if self._scheduled_at is not None:
            self._cancel_alarm()
            return

        selected_days = {
            day_index
            for day_index, checkbox in enumerate(
                self._weekday_checkboxes, start=1
            )
            if checkbox.isChecked()
        }
        if not selected_days:
            self.status_label.setText(self.locale["no_weekdays_error"])
            return

        camera_index = self.camera_picker.currentData()
        if camera_index is None:
            self.status_label.setText(self.locale["no_camera_error"])
            return

        self._selected_days = selected_days
        self._alarm_time = self.time_picker.time().toPython()
        self._selected_item_id = int(self.object_picker.currentData())
        self._selected_item_label = self.object_picker.currentText()
        self._selected_camera_index = int(camera_index)
        self._scheduled_at = self._next_alarm_datetime()
        self._clock.start(250)
        self.alarm_button.setText(self.locale["cancel_alarm"])
        self._set_schedule_controls_enabled(False)
        selected_day_labels = "、".join(
            self._weekday_checkboxes[index - 1].text()
            for index in sorted(selected_days)
        )
        self.status_label.setText(
            self.locale["alarm_set"].format(
                days=selected_day_labels,
                time=self.time_picker.time().toString("HH:mm"),
                item=self._selected_item_label,
            )
        )

    def _set_schedule_controls_enabled(self, enabled: bool) -> None:
        self.time_picker.setEnabled(enabled)
        self.object_picker.setEnabled(enabled)
        self.camera_picker.setEnabled(enabled)
        self._camera_refresh_button.setEnabled(enabled)
        self._camera_settings_button.setEnabled(enabled)
        for checkbox in self._weekday_checkboxes:
            checkbox.setEnabled(enabled)

    def _cancel_alarm(self) -> None:
        self._scheduled_at = None
        self._clock.stop()
        self._stop_ringing()
        self.alarm_button.setText(self.locale["set_alarm"])
        self._set_schedule_controls_enabled(True)
        self.status_label.setText(self.locale["alarm_cancelled"])

    def _next_alarm_datetime(self) -> QDateTime:
        if self._alarm_time is None:
            raise ValueError("尚未設定鬧鐘時間。")
        next_datetime = next_weekly_datetime(
            self._selected_days,
            self._alarm_time,
            datetime.now(),
        )
        return QDateTime(
            next_datetime.year,
            next_datetime.month,
            next_datetime.day,
            next_datetime.hour,
            next_datetime.minute,
            next_datetime.second,
        )

    def _check_alarm(self) -> None:
        if self._scheduled_at is None or QDateTime.currentDateTime() < self._scheduled_at:
            return

        self._scheduled_at = self._next_alarm_datetime()
        self._ringing = True
        self.alarm_button.setEnabled(False)
        self.alarm_button.setText(self.locale["alarm_active"])
        self.status_label.setText(
            self.locale["scan_prompt"].format(item=self._selected_item_label)
        )

        self._ringing_window = AlarmRingingWindow(self._selected_item_label)
        self._ringing_window.confirmed.connect(self._on_ringing_confirmed)
        self._ringing_window.show()
        self._ringing_window.raise_()
        self._ringing_window.activateWindow()
        self._start_alarm_sound()
        if self._selected_item_id is None:
            self._on_detection_error(self.locale["missing_object_error"])
            return
        self._start_detection(self._selected_item_id)
        if self._tray_available:
            self.tray.showMessage(
                self.locale["app_title"],
                self.locale["scan_prompt"].format(item=self._selected_item_label),
            )

    def _start_detection(self, class_id: int) -> None:
        thread = QThread(self)
        worker = ObjectDetectionWorker(
            class_id,
            self._selected_camera_index,
            self.locale["camera_open_error"],
            self.locale["camera_read_error"],
        )
        worker.moveToThread(thread)
        thread.started.connect(worker.run)
        worker.frame_ready.connect(self._on_frame)
        worker.camera_ready.connect(self._on_camera_ready)
        worker.detected.connect(self._on_detected)
        worker.error.connect(self._on_detection_error)
        worker.finished.connect(thread.quit)
        thread.finished.connect(worker.deleteLater)
        thread.finished.connect(thread.deleteLater)
        thread.finished.connect(self._on_detection_finished)
        self._detector_thread = thread
        self._detector_worker = worker
        thread.start()

    def _start_alarm_sound(self) -> None:
        thread = QThread(self)
        worker = AlarmSoundWorker()
        worker.moveToThread(thread)
        thread.started.connect(worker.run)
        worker.error.connect(self._on_sound_error)
        worker.finished.connect(thread.quit)
        thread.finished.connect(worker.deleteLater)
        thread.finished.connect(thread.deleteLater)
        thread.finished.connect(self._on_sound_finished)
        self._sound_thread = thread
        self._sound_worker = worker
        thread.start()

    def _on_camera_ready(self) -> None:
        if self._ringing_window is not None:
            self._ringing_window.set_status(self.locale["camera_opened"])

    def _on_frame(self, frame: object) -> None:
        if self._ringing_window is not None:
            self._ringing_window.show_frame(frame)

    def _on_sound_error(self, message: str) -> None:
        if self._ringing and self._ringing_window is not None:
            self._ringing_window.set_status(
                self.locale["sound_error"].format(message=message)
            )

    def _on_sound_finished(self) -> None:
        self._sound_thread = None
        self._sound_worker = None
        if self._quit_requested and self._detector_thread is None:
            QApplication.quit()

    def _on_detected(self) -> None:
        if not self._ringing or self._quit_requested:
            return
        item = self._selected_item_label
        self._stop_ringing()
        if self._ringing_window is not None:
            self._ringing_window.complete(
                self.locale["alarm_dismissed"].format(item=item)
            )
        self.status_label.setText(
            self.locale["alarm_dismissed"].format(item=item)
        )

    def _on_ringing_confirmed(self) -> None:
        self._ringing_window = None
        self.show_window()

    def _on_detection_error(self, message: str) -> None:
        self._stop_ringing()
        if self._quit_requested:
            return
        if self._ringing_window is not None:
            self._ringing_window.show_error(
                self.locale["error_details"].format(message=message)
            )
        self.status_label.setText(self.locale["detection_error"])
        QMessageBox.warning(
            self,
            self.locale["detection_error"],
            self.locale["error_details"].format(message=message),
        )

    def _stop_ringing(self) -> None:
        self._ringing = False
        if self._detector_worker is not None:
            self._detector_worker.request_stop()
        if self._sound_worker is not None:
            self._sound_worker.request_stop()
        self.alarm_button.setEnabled(True)
        if self._scheduled_at is not None:
            self.alarm_button.setText(self.locale["cancel_alarm"])

    def _on_detection_finished(self) -> None:
        self._detector_thread = None
        self._detector_worker = None
        if self._quit_requested and self._sound_thread is None:
            QApplication.quit()

    def closeEvent(self, event: QCloseEvent) -> None:
        if self._tray_available:
            self.hide()
            event.ignore()
            return
        event.accept()
        QTimer.singleShot(0, self._quit_app)

    def _quit_app(self) -> None:
        self._quit_requested = True
        self._clock.stop()
        self._scheduled_at = None
        self._stop_ringing()
        if self._detector_thread is not None or self._sound_thread is not None:
            self.hide()
            self.tray.hide()
            return
        self.tray.hide()
        QApplication.quit()
