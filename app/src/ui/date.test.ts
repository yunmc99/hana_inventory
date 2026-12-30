import { dayText } from './date';

const now = new Date(2026, 11, 29, 9);
test('올해면 월과 일만, 지난해면 해까지 나온다', () => {
  expect(dayText('2026-12-20', now)).toBe('12월 20일');
  expect(dayText('2025-03-01', now)).toBe('2025년 3월 1일');
  expect(dayText(new Date(2026, 11, 29, 1).toISOString(), now)).toBe('오늘');
  expect(dayText('2026-12-28', now)).toBe('어제');
  expect(dayText(null, now)).toBe('날짜 모름');
});
