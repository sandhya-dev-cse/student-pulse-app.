const assert = require('node:assert/strict');
const {
  resolveDateString,
  computeDurationMinutes,
  applyAttendanceAction,
  computePresentStreak,
} = require('./logic');

// 1. Date resolution respects valid YYYY-MM-DD and falls back cleanly
assert.equal(resolveDateString('2026-12-17'), '2026-12-17');
assert.equal(resolveDateString('bad-date', new Date(2026, 11, 17)), '2026-12-17');

// 2. Duration calculation
const t1 = new Date('2026-12-17T09:00:00Z');
const t2 = new Date('2026-12-17T11:30:00Z');
assert.equal(computeDurationMinutes(t1, t2), 150);
assert.equal(computeDurationMinutes(t2, t1), 0);

// 3. Attendance state machine transitions
const checkOutEarly = applyAttendanceAction(null, 'check_out', { now: t1 });
assert.equal(checkOutEarly.ok, false);

const markAbsent = applyAttendanceAction(null, 'absent', { absentReason: 'Fever' });
assert.equal(markAbsent.ok, true);
assert.equal(markAbsent.patch.status, 'absent');
assert.equal(markAbsent.patch.absentReason, 'Fever');

// Cannot check in while marked absent
const checkInWhileAbsent = applyAttendanceAction(markAbsent.patch, 'check_in', { now: t1 });
assert.equal(checkInWhileAbsent.ok, false);

// Switching to present clears absentReason and allows check-in -> check-out
const markPresent = applyAttendanceAction(markAbsent.patch, 'present');
assert.equal(markPresent.ok, true);
assert.equal(markPresent.patch.absentReason, '');

const checkIn = applyAttendanceAction(markPresent.patch, 'check_in', { now: t1 });
assert.equal(checkIn.ok, true);

const absentAfterCheckIn = applyAttendanceAction(checkIn.patch, 'absent');
assert.equal(absentAfterCheckIn.ok, false);

const checkOut = applyAttendanceAction(checkIn.patch, 'check_out', { now: t2 });
assert.equal(checkOut.ok, true);
assert.equal(checkOut.patch.totalMinutes, 150);

// 4. Present streak calculation
const streak = computePresentStreak(
  [
    { date: '2026-12-17', status: 'present' },
    { date: '2026-12-16', status: 'present' },
    { date: '2026-12-15', status: 'absent' },
    { date: '2026-12-14', status: 'present' },
  ],
  '2026-12-17'
);
assert.equal(streak, 2);

console.log('All StudentPulse logic checks passed.');
