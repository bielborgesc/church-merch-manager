/** Today as YYYY-MM-DD in the device's time zone (business dates have no time). */
export function todayIso(): string {
  return toIsoDate(new Date());
}

export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

function parseIsoDate(iso: string): Date {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "2027-05-20" → "20/05". */
export function formatDayMonth(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "2027-05-20" → "20/05/2027". */
export function formatDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** "qui., 20 de mai." style, for promise shortcuts. */
export function formatWeekdayDate(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Next date that falls on the given weekday (0 = Sunday), never today. */
export function nextWeekday(fromIso: string, weekday: number): string {
  const date = parseIsoDate(fromIso);
  const distance = (weekday - date.getDay() + 7) % 7 || 7;
  return addDays(fromIso, distance);
}

/** An instant as "agora", "há 5 min", "há 3 h" or "20/05 às 19:41". */
export function formatSince(instant: string, now = new Date()): string {
  const date = new Date(instant);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 24 * 60) return `há ${Math.floor(minutes / 60)} h`;
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${formatDayMonth(toIsoDate(date))} às ${time}`;
}
