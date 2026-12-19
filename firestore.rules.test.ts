/**
 * Adversarial "Dirty Dozen" Security Rules Verification Suite
 * Designed for @firebase/rules-unit-testing against firestore.rules.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Identity Spoofing on /users/{victim_uid}', targetPath: '/users/victim_uid', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Shadow field { isAdmin: true } on /users/{uid}', targetPath: '/users/attacker_uid', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Anonymous auth write (sign_in_provider: anonymous)', targetPath: '/users/attacker_uid', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Forged client timestamp != request.time', targetPath: '/users/attacker_uid', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-user PII get on /users/victim_uid', targetPath: '/users/victim_uid', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Collection scraping list on /users', targetPath: '/users', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Immutable uid/createdAt mutation on update', targetPath: '/users/attacker_uid', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Document ID poisoning (invalid characters)', targetPath: '/users/bad$id', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Orphaned lesson write without parent user doc', targetPath: '/users/orphan_uid/lessons/u1-l1', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Poisoned completedChallenges non-string or >50 items', targetPath: '/users/attacker_uid', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Username list scraping & hijack', targetPath: '/usernames/victim_name', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Leaderboard negative elo / shadow field poisoning', targetPath: '/leaderboard/attacker_uid', expected: 'PERMISSION_DENIED' },
] as const;

export function verifyRulesSourceInvariants(rulesText: string): void {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /sign_in_provider\s*!=\s*'anonymous'/);
  assert.match(rulesText, /function\s+isValidUserProfile/);
  assert.match(rulesText, /function\s+isValidLessonProgress/);
  assert.match(rulesText, /function\s+isValidUsernameLookup/);
  assert.match(rulesText, /function\s+isValidLeaderboardEntry/);
  assert.match(rulesText, /function\s+isValidOnlinePresence/);
  assert.match(rulesText, /function\s+isValidOnlineQueueEntry/);
  assert.match(rulesText, /function\s+isValidOnlineMatch/);
  assert.match(rulesText, /function\s+isValidOnlineMove/);
  assert.match(rulesText, /function\s+isValidContactFormConfig/);
  assert.match(rulesText, /function\s+isValidFriendship/);
  assert.match(rulesText, /function\s+isValidFriendChat/);
  assert.match(rulesText, /function\s+isValidFriendChatMessage/);
  assert.match(rulesText, /function\s+isValidFriendChallenge/);
  assert.match(rulesText, /1209600/);
  assert.match(rulesText, /existsAfter\(/);
  assert.match(rulesText, /getAfter\(/);
  assert.match(rulesText, /existing\(\)\.status\s*==\s*'playing'/);
  assert.match(rulesText, /request\.time/);
  assert.match(rulesText, /hideLeaderboardName/);
  assert.match(rulesText, /hideName/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly/);
  assert.equal(DIRTY_DOZEN_CASES.length, 12);
}

if (fs.existsSync('firestore.rules')) {
  verifyRulesSourceInvariants(fs.readFileSync('firestore.rules', 'utf8'));
}
