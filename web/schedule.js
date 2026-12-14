export const WEEKDAYS = [
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六",
  "星期日",
];

export function parseTime(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    throw new Error("請選擇有效的時：分。");
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    throw new Error("請選擇有效的時：分。");
  }
  return { hour, minute };
}

export function getNextAlarm(selectedDays, timeValue, now = new Date()) {
  if (!selectedDays.length) {
    throw new Error("請至少選擇一個星期。");
  }
  const { hour, minute } = parseTime(timeValue);
  const selected = new Set(selectedDays);

  for (let offset = 0; offset < 8; offset += 1) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    const jsDay = candidate.getDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;
    if (selected.has(isoDay) && candidate > now) {
      return candidate;
    }
  }

  throw new Error("找不到下一個鬧鐘時間。");
}
