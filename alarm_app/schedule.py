from datetime import datetime, time, timedelta


def next_weekly_datetime(
    selected_days: set[int],
    alarm_time: time,
    now: datetime,
) -> datetime:
    if not selected_days:
        raise ValueError("至少要選擇一天。")

    alarm_time = alarm_time.replace(second=0, microsecond=0)
    for offset in range(8):
        candidate_date = now.date() + timedelta(days=offset)
        candidate = datetime.combine(candidate_date, alarm_time)
        if candidate_date.isoweekday() in selected_days and candidate > now:
            return candidate

    raise ValueError("找不到下一個鬧鐘時間。")
