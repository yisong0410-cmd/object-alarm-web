import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from alarm_app.alarm_sound import AlarmSoundWorker


class AlarmSoundTests(unittest.TestCase):
    def test_worker_repeats_windows_tone_until_stopped(self) -> None:
        winsound = SimpleNamespace(
            Beep=Mock(side_effect=lambda *_: worker.request_stop())
        )
        worker = AlarmSoundWorker()
        errors: list[str] = []
        finished: list[bool] = []
        worker.error.connect(errors.append)
        worker.finished.connect(lambda: finished.append(True))

        with patch.dict(sys.modules, {"winsound": winsound}):
            worker.run()

        winsound.Beep.assert_called_once_with(880, 500)
        self.assertEqual(errors, [])
        self.assertEqual(finished, [True])


if __name__ == "__main__":
    unittest.main()
