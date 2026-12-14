import threading

from PySide6.QtCore import QObject, Signal


class AlarmSoundWorker(QObject):
    error = Signal(str)
    finished = Signal()

    def __init__(self) -> None:
        super().__init__()
        self._stop_event = threading.Event()

    def request_stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:
        try:
            import winsound

            while not self._stop_event.is_set():
                winsound.Beep(880, 500)
                self._stop_event.wait(0.25)
        except (ImportError, RuntimeError, OSError) as exc:
            self.error.emit(str(exc))
        finally:
            self.finished.emit()
