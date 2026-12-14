import time

import cv2
from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QCloseEvent, QImage, QPixmap
from PySide6.QtWidgets import (
    QDialog,
    QLabel,
    QPushButton,
    QVBoxLayout,
)

from alarm_app.localization import load_locale


class AlarmRingingWindow(QDialog):
    confirmed = Signal()

    def __init__(self, target_item: str) -> None:
        super().__init__()
        self.locale = load_locale()
        self._allow_close = False
        self._ringing_started_at = time.monotonic()

        self.setWindowTitle(self.locale["ringing_title"])
        self.setMinimumSize(720, 560)
        self.setWindowFlags(
            Qt.WindowType.Window
            | Qt.WindowType.WindowStaysOnTopHint
        )

        layout = QVBoxLayout(self)
        title = QLabel(self.locale["ringing_title"])
        title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        title.setStyleSheet("font-size: 28px; font-weight: bold;")
        layout.addWidget(title)

        instruction = QLabel(
            self.locale["ringing_instruction"].format(item=target_item)
        )
        instruction.setAlignment(Qt.AlignmentFlag.AlignCenter)
        instruction.setStyleSheet("font-size: 18px;")
        instruction.setWordWrap(True)
        layout.addWidget(instruction)

        self.status_label = QLabel(self.locale["camera_starting"])
        self.status_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.status_label.setWordWrap(True)
        layout.addWidget(self.status_label)

        self.elapsed_label = QLabel(self.locale["elapsed_running"].format(seconds=0))
        self.elapsed_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.elapsed_label.setStyleSheet("font-size: 20px; font-weight: bold;")
        layout.addWidget(self.elapsed_label)

        self._elapsed_timer = QTimer(self)
        self._elapsed_timer.setInterval(1000)
        self._elapsed_timer.timeout.connect(self._update_elapsed)
        self._elapsed_timer.start()

        self.preview = QLabel(self.locale["camera_waiting"])
        self.preview.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.preview.setMinimumHeight(380)
        self.preview.setStyleSheet("background: #202020; color: white;")
        layout.addWidget(self.preview, 1)

        self.confirm_button = QPushButton(self.locale["confirm"])
        self.confirm_button.setEnabled(False)
        self.confirm_button.clicked.connect(self.confirm)
        layout.addWidget(self.confirm_button)

    def show_frame(self, frame: object) -> None:
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        height, width, channels = rgb.shape
        image = QImage(
            rgb.data,
            width,
            height,
            channels * width,
            QImage.Format.Format_RGB888,
        ).copy()
        pixmap = QPixmap.fromImage(image)
        self.preview.setPixmap(
            pixmap.scaled(
                self.preview.size(),
                Qt.AspectRatioMode.KeepAspectRatio,
                Qt.TransformationMode.SmoothTransformation,
            )
        )

    def set_status(self, status: str) -> None:
        self.status_label.setText(status)

    def elapsed_seconds(self) -> int:
        return int(time.monotonic() - self._ringing_started_at)

    def _update_elapsed(self) -> None:
        self.elapsed_label.setText(
            self.locale["elapsed_running"].format(
                seconds=self.elapsed_seconds()
            )
        )

    def complete(self, message: str) -> None:
        self._elapsed_timer.stop()
        seconds = self.elapsed_seconds()
        self.status_label.setText(message)
        self.elapsed_label.setText(
            self.locale["elapsed_result"].format(seconds=seconds)
        )
        self._allow_close = True
        self.confirm_button.setEnabled(True)

    def show_error(self, message: str) -> None:
        self._elapsed_timer.stop()
        self.status_label.setText(message)
        self._allow_close = True
        self.confirm_button.setEnabled(True)

    def confirm(self) -> None:
        self._allow_close = True
        self.confirmed.emit()
        self.close()

    def closeEvent(self, event: QCloseEvent) -> None:
        if self._allow_close:
            event.accept()
        else:
            event.ignore()
