import unittest

from PySide6.QtWidgets import QApplication

from alarm_app.ringing_window import AlarmRingingWindow


class RingingWindowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.app = QApplication.instance() or QApplication([])

    def test_complete_keeps_window_open_and_enables_confirmation(self) -> None:
        window = AlarmRingingWindow("杯子")
        window._ringing_started_at -= 2.25
        window.show()
        self.app.processEvents()

        window.complete("已辨識到杯子")

        self.assertTrue(window.isVisible())
        self.assertTrue(window.confirm_button.isEnabled())
        self.assertIn("2", window.elapsed_label.text())
        self.assertTrue(window._allow_close)

        confirmed: list[bool] = []
        window.confirmed.connect(lambda: confirmed.append(True))
        window.confirm()

        self.assertEqual(confirmed, [True])


if __name__ == "__main__":
    unittest.main()
