import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_FRIENDLY_SECONDS,
  SECONDS_PER_DAY,
  clampFriendlyTimeControl,
  formatFriendlyClock,
  formatFriendlyTimeControl,
  inferDaysPerMove,
  makePairId,
} from './friends';

test('makePairId is deterministic regardless of argument order', () => {
  assert.equal(makePairId('alice', 'bob'), 'alice_bob');
  assert.equal(makePairId('bob', 'alice'), 'alice_bob');
});

test('clampFriendlyTimeControl supports 1d, 7d, and caps correspondence at 14 days max', () => {
  assert.deepEqual(clampFriendlyTimeControl({ timed: false }), {
    timed: false,
    timeSeconds: 0,
    incrementSecs: 0,
    daysPerMove: 0,
  });

  const oneDay = clampFriendlyTimeControl({ timed: true, daysPerMove: 1 });
  assert.equal(oneDay.timeSeconds, SECONDS_PER_DAY);
  assert.equal(oneDay.daysPerMove, 1);

  const sevenDays = clampFriendlyTimeControl({ timed: true, daysPerMove: 7 });
  assert.equal(sevenDays.timeSeconds, 7 * SECONDS_PER_DAY);
  assert.equal(sevenDays.daysPerMove, 7);

  const overMax = clampFriendlyTimeControl({ timed: true, daysPerMove: 30, incrementSecs: 10 });
  assert.equal(overMax.timeSeconds, MAX_FRIENDLY_SECONDS);
  assert.equal(overMax.daysPerMove, 14);
  assert.equal(overMax.incrementSecs, 0);

  const rt = clampFriendlyTimeControl({ timed: true, timeSeconds: 600, incrementSecs: 99 });
  assert.equal(rt.timeSeconds, 600);
  assert.equal(rt.incrementSecs, 30);
});

test('formatFriendlyTimeControl and formatFriendlyClock format realtime and multi-day games', () => {
  assert.equal(
    formatFriendlyTimeControl({ timed: false, timeSeconds: 0 }, 'es'),
    'Sin tiempo'
  );
  assert.equal(
    formatFriendlyTimeControl({ timed: true, timeSeconds: 86400, daysPerMove: 1 }, 'es'),
    '1 día / jugada'
  );
  assert.equal(
    formatFriendlyTimeControl({ timed: true, timeSeconds: 604800, daysPerMove: 7 }, 'es'),
    '7 días / jugada'
  );
  assert.equal(
    formatFriendlyTimeControl({ timed: true, timeSeconds: 1209600, daysPerMove: 14 }, 'en'),
    '14 days / move'
  );
  assert.equal(
    formatFriendlyTimeControl({ timed: true, timeSeconds: 600, incrementSecs: 5 }, 'es'),
    '10m + 5s'
  );
  assert.equal(inferDaysPerMove(7 * SECONDS_PER_DAY), 7);
  assert.equal(inferDaysPerMove(600), 0);

  assert.equal(formatFriendlyClock(14 * SECONDS_PER_DAY - 3600, true), '13d 23h');
  assert.equal(formatFriendlyClock(599, false), '9:59');
});
