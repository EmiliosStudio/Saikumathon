import test from 'node:test';
import assert from 'node:assert/strict';
import type { UserProfile } from '../components/AuthModal.tsx';
import {
  authenticateLocalAccount,
  confirmLocalPasswordReset,
  createLocalPasswordResetCode,
  findLocalAccountByIdentifier,
  loadStaticUser,
  saveLocalAccount,
  saveStaticUser,
  syncLocalAccountProfile,
  type StorageLike,
} from './api.ts';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(k) {
      return store.get(k) ?? null;
    },
    setItem(k, v) {
      store.set(k, v);
    },
    removeItem(k) {
      store.delete(k);
    },
  };
}

function makeSampleProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'uid_emilio_1',
    username: 'emilio_jose_arjona',
    email: 'emilio@example.com',
    avatarUrl: './assets/blanca-perro.png',
    elo: 1200,
    coins: 100,
    xp: 0,
    streak: 0,
    previousStreak: 0,
    streakFreezes: 0,
    hintCredits: 2,
    undoTokens: 1,
    lastDailyDate: null,
    wins: 0,
    losses: 0,
    draws: 0,
    completedLessons: [],
    completedChallenges: [],
    firebaseUid: 'uid_emilio_1',
    ...overrides,
  };
}

test('registered account survives logout and logs back in by username or email', async () => {
  const storage = createMemoryStorage();
  const profile = makeSampleProfile({ coins: 145, xp: 80 });

  await saveLocalAccount(profile, 'Secret123!', storage);
  saveStaticUser(profile, storage);
  assert.equal(loadStaticUser(storage)?.username, 'emilio_jose_arjona');

  // Simulate user clicking "Cerrar sesión"
  saveStaticUser(null, storage);
  assert.equal(loadStaticUser(storage), null);

  // Wrong password must fail
  const wrong = await authenticateLocalAccount('emilio_jose_arjona', 'WrongPass', storage);
  assert.equal(wrong.ok, false);

  // Login by username succeeds and restores saved progress
  const byUser = await authenticateLocalAccount('emilio_jose_arjona', 'Secret123!', storage);
  assert.equal(byUser.ok, true);
  if (byUser.ok) {
    assert.equal(byUser.user.coins, 145);
    assert.equal(byUser.user.xp, 80);
  }

  // Logout again and login by email (case-insensitive)
  saveStaticUser(null, storage);
  const byEmail = await authenticateLocalAccount('EMILIO@example.com', 'Secret123!', storage);
  assert.equal(byEmail.ok, true);
});

test('syncLocalAccountProfile updates stats and settings without erasing password hash', async () => {
  const storage = createMemoryStorage();
  const profile = makeSampleProfile();
  await saveLocalAccount(profile, 'MyPass99', storage);

  const updated = { ...profile, username: 'emilio_pro', coins: 220, wins: 3 };
  syncLocalAccountProfile(updated, storage);
  saveStaticUser(null, storage);

  const login = await authenticateLocalAccount('emilio_pro', 'MyPass99', storage);
  assert.equal(login.ok, true);
  if (login.ok) {
    assert.equal(login.user.coins, 220);
    assert.equal(login.user.wins, 3);
  }
});

test('local password reset flow issues a code and updates password', async () => {
  const storage = createMemoryStorage();
  const profile = makeSampleProfile();
  await saveLocalAccount(profile, 'OldPassword1', storage);
  saveStaticUser(null, storage);

  const found = findLocalAccountByIdentifier('emilio_jose_arjona', storage);
  assert.equal(found?.profile.email, 'emilio@example.com');

  const issued = await createLocalPasswordResetCode('emilio_jose_arjona', storage);
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  const badConfirm = await confirmLocalPasswordReset(
    'emilio_jose_arjona',
    '000000',
    'NewPassword2',
    storage
  );
  assert.equal(badConfirm.ok, false);

  const goodConfirm = await confirmLocalPasswordReset(
    'emilio_jose_arjona',
    issued.code,
    'NewPassword2',
    storage
  );
  assert.equal(goodConfirm.ok, true);

  saveStaticUser(null, storage);
  const oldLogin = await authenticateLocalAccount('emilio_jose_arjona', 'OldPassword1', storage);
  assert.equal(oldLogin.ok, false);

  const newLogin = await authenticateLocalAccount('emilio_jose_arjona', 'NewPassword2', storage);
  assert.equal(newLogin.ok, true);
});
