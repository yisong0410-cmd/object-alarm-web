import os
import threading
import time

import cv2
from PySide6.QtCore import QObject, Signal
from ultralytics import YOLO


class ObjectDetectionWorker(QObject):
    frame_ready = Signal(object)
    camera_ready = Signal()
    detected = Signal()
    error = Signal(str)
    finished = Signal()

    def __init__(
        self,
        target_class_id: int,
        camera_index: int,
        camera_open_error: str,
        camera_read_error: str,
    ) -> None:
        super().__init__()
        self.target_class_id = target_class_id
        self.camera_index = camera_index
        self._camera_open_error = camera_open_error
        self._camera_read_error = camera_read_error
        self._stop_event = threading.Event()

    def request_stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:
        camera = None
        try:
            camera = cv2.VideoCapture(self.camera_index, cv2.CAP_DSHOW)
            if not camera.isOpened():
                raise RuntimeError(self._camera_open_error)

            camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            self.camera_ready.emit()

            model_path = os.environ.get("OBJECT_ALARM_MODEL", "yolo11n.pt")
            model = YOLO(model_path)

            while not self._stop_event.is_set():
                started_at = time.monotonic()
                success, frame = camera.read()
                if not success:
                    raise RuntimeError(self._camera_read_error)

                result = model.predict(
                    source=frame,
                    classes=[self.target_class_id],
                    conf=0.45,
                    verbose=False,
                )[0]
                self.frame_ready.emit(result.plot())

                if result.boxes is not None and len(result.boxes) > 0:
                    self.detected.emit()
                    break

                time.sleep(max(0.0, 0.18 - (time.monotonic() - started_at)))
        except Exception as exc:
            self.error.emit(str(exc))
        finally:
            if camera is not None:
                camera.release()
            self.finished.emit()


def enumerate_camera_indices(max_index: int = 8) -> list[int]:
    available: list[int] = []
    for index in range(max_index + 1):
        camera = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        try:
            if camera.isOpened():
                available.append(index)
        finally:
            camera.release()
    return available
