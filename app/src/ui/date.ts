/** `on` is a plain day (2026-12-20) or a moment. A plain day has no time zone, so it must not shift. */
export function dayText(on: string | null, now = new Date()): string {
  if (!on) return '날짜 모름';
  const [y, m, d] = on.length === 10 ? on.split('-').map(Number) : ((t) => [t.getFullYear(), t.getMonth() + 1, t.getDate()])(new Date(on));
  const ago = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y!, m! - 1, d)) / 86_400_000);
  if (ago === 0) return '오늘';
  if (ago === 1) return '어제';
  return `${y === now.getFullYear() ? '' : `${y}년 `}${m}월 ${d}일`;
}
