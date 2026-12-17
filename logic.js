const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Resolve a YYYY-MM-DD date string, preferring a valid client-supplied date
 * so device timezone boundaries match the student's local day.
 */
function resolveDateString(inputDate, now = new Date()) {
  if (typeof inputDate === 'string' && DATE_RE.test(inputDate.trim())) {
    return inputDate.trim();
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Compute whole elapsed minutes between two timestamps.
 */
function computeDurationMinutes(checkInAt, checkOutAt) {
  if (!checkInAt || !checkOutAt) return 0;
  const start = new Date(checkInAt).getTime();
  const end = new Date(checkOutAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.round((end - start) / 60000);
}

/**
 * Validate and compute next attendance state for an action:
 * 'present' | 'absent' | 'check_in' | 'check_out'
 * Returns { ok: true, patch } or { ok: false, error }.
 */
function applyAttendanceAction(currentRecord, action, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const rec = currentRecord || {};

  switch (action) {
    case 'present':
      return {
        ok: true,
        patch: { status: 'present', absentReason: '' },
      };

    case 'absent':
      if (rec.checkInAt) {
        return {
          ok: false,
          error: 'Already checked in today; cannot mark absent.',
        };
      }
      return {
        ok: true,
        patch: {
          status: 'absent',
          absentReason: String(options.absentReason || '').trim().slice(0, 200),
        },
      };

    case 'check_in':
      if (rec.status === 'absent') {
        return {
          ok: false,
          error: 'Marked absent today. Switch to Present before checking in.',
        };
      }
      if (rec.checkInAt) {
        return { ok: false, error: 'Already checked in today.' };
      }
      return {
        ok: true,
        patch: { status: 'present', absentReason: '', checkInAt: now },
      };

    case 'check_out':
      if (!rec.checkInAt) {
        return { ok: false, error: 'Please check in before checking out.' };
      }
      if (rec.checkOutAt) {
        return { ok: false, error: 'Already checked out today.' };
      }
      return {
        ok: true,
        patch: {
          checkOutAt: now,
          totalMinutes: computeDurationMinutes(rec.checkInAt, now),
        },
      };

    default:
      return { ok: false, error: 'Invalid attendance action.' };
  }
}

/**
 * Count consecutive 'present' days ending on referenceDate (or yesterday if today isn't marked yet).
 */
function computePresentStreak(records, referenceDate) {
  const presentDates = new Set(
    (records || []).filter((r) => r.status === 'present').map((r) => r.date)
  );
  if (presentDates.size === 0) return 0;

  const shiftDay = (dateStr, delta) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return dt.toISOString().slice(0, 10);
  };

  let cursor = resolveDateString(referenceDate);
  if (!presentDates.has(cursor)) {
    cursor = shiftDay(cursor, -1);
  }

  let streak = 0;
  while (presentDates.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

module.exports = {
  resolveDateString,
  computeDurationMinutes,
  applyAttendanceAction,
  computePresentStreak,
};
