import sys

from PySide6.QtWidgets import QApplication

from alarm_app.main_window import AlarmWindow


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("物品掃描鬧鐘")
    app.setQuitOnLastWindowClosed(False)

    window = AlarmWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
