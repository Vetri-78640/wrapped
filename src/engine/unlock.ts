// When a year's Wrapped opens: past years always, the current year from
// December 22, local time. Shared by the API, the dashboard and the player
// so the lock holds everywhere.

export const UNLOCK_MONTH = 11; // December, zero-based
export const UNLOCK_DAY = 22;

export function wrappedUnlocked(year: number, now: Date = new Date()): boolean {
  const y = now.getFullYear();
  if (year < y) return true;
  if (year > y) return false;
  return now.getMonth() > UNLOCK_MONTH || (now.getMonth() === UNLOCK_MONTH && now.getDate() >= UNLOCK_DAY);
}

export function daysUntilUnlock(now: Date = new Date()): number {
  const target = new Date(now.getFullYear(), UNLOCK_MONTH, UNLOCK_DAY);
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 86_400_000));
}
