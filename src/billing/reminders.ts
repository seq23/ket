import { hasPlan, type Access } from './products';

export function reminderDate(access: Access, now = Date.now()) {
  const renews = Date.parse(access.plan?.renewsAt ?? '');
  if (!hasPlan(access, now) || !Number.isFinite(renews) || renews <= now) return null;
  // If restored inside the 24-hour window, remind the viewer as soon as possible.
  return new Date(Math.max(now, renews - 24 * 60 * 60 * 1_000));
}
