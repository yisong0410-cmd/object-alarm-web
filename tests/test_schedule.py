import unittest
from datetime import datetime, time

from alarm_app.schedule import next_weekly_datetime


class ScheduleTests(unittest.TestCase):
    def test_next_weekly_datetime_skips_past_time_on_selected_day(self) -> None:
        now = datetime(2026, 12, 14, 11, 35, 30)
        result = next_weekly_datetime({1}, time(11, 35), now)

        self.assertEqual(result, datetime(2026, 12, 21, 11, 35))

    def test_next_weekly_datetime_uses_future_time_today(self) -> None:
        now = datetime(2026, 12, 14, 11, 34, 50)
        result = next_weekly_datetime({1}, time(11, 35), now)

        self.assertEqual(result, datetime(2026, 12, 14, 11, 35))

    def test_next_weekly_datetime_finds_next_selected_day(self) -> None:
        now = datetime(2026, 12, 14, 12, 0)
        result = next_weekly_datetime({2, 3}, time(8, 30), now)

        self.assertEqual(result, datetime(2026, 12, 15, 8, 30))


if __name__ == "__main__":
    unittest.main()
