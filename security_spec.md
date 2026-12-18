# Security Specification — Saikumathon Firestore Rules

## 1. Data Invariants
1. **Owner-Only PII Isolation (`/users/{userId}`)**: User documents containing `email` and `avatarUrl` can ONLY be read (`get`) and written (`create`, `update`) by the authenticated non-anonymous owner (`request.auth.uid == userId && request.auth.token.firebase.sign_in_provider != 'anonymous'`). Blanket `list` is forbidden.
2. **Relational Subcollection Gate (`/users/{userId}/lessons/{lessonId}`)**: A lesson completion record cannot exist without a parent `/users/{userId}` document verified via `exists(/databases/$(database)/documents/users/$(userId))`, and `uid` must equal `request.auth.uid`.
3. **Immutable Identity & Creation Timestamp**: `uid` and `createdAt` cannot be modified after creation (`incoming().uid == existing().uid && incoming().createdAt == existing().createdAt`).
4. **Server Timestamps**: `createdAt` on create and `updatedAt` / `completedAt` / `lastSeen` on write MUST equal `request.time`.
5. **No PII in Public Collections**: `/usernames/{usernameLower}` contains only `{ uid, username, createdAt, updatedAt }` (`list` forbidden); `/leaderboard/{userId}` contains only `{ uid, username, avatarUrl, elo, wins, xp, updatedAt }` (`list` explicitly constrained to `resource.data.elo is int && resource.data.elo >= 0`); `/online_presence/{sessionId}` and `/online_queue/{sessionId}` contain zero email/PII fields.
6. **Atomic Matchmaking & Terminal Match Locking (`/online_queue`, `/online_matches`, `/online_matches/{matchId}/moves`)**:
   - Claiming a `'waiting'` queue document (`status: 'waiting' -> 'matched'`) requires `existsAfter(/databases/$(database)/documents/online_matches/$(incoming().matchId))` and cannot overwrite an already-`'matched'` entry.
   - `/online_matches/{matchId}` is readable (`get`) ONLY by participants (`blancaUid == request.auth.uid || negraUid == request.auth.uid`), with `list` forbidden. Once `status != 'playing'`, terminal state locking forbids all further updates.
   - Submitting a move atomically requires BOTH the move creation in `/moves/{moveIndex}` (`getAfter` parent `moveCount == moveIndex + 1`, `parent.turn == incoming().color`) AND parent `online_matches/{matchId}` update (`existsAfter` move doc).
7. **Strict Schema & Bounds**: All strings have `.size()` caps, IDs match `^[a-zA-Z0-9_\\-.]+$`, `completedChallenges` is bounded to `<= 50` entries with first-element type checks, coordinates are bounded `0..9`, and no extra shadow fields are allowed (`hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on User Create**: Write `/users/victim_uid` while signed in as `attacker_uid` with `{ uid: "victim_uid", ... }`. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection (User Create)**: Write `/users/attacker_uid` with valid fields plus ghost key `{ isAdmin: true }`. -> `PERMISSION_DENIED`.
3. **Anonymous / Unauthenticated Write**: Anonymous or unauthenticated caller writes `/users/attacker_uid` or `/online_queue/{sessionId}`. -> `PERMISSION_DENIED`.
4. **Client Timestamp Forgery**: Write `/users/attacker_uid` or `/online_matches/{matchId}` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`.
5. **Cross-User PII Read & Match Eavesdrop**: Signed-in `attacker_uid` executes `getDoc(/users/victim_uid)` or `getDoc(/online_matches/private_match)`. -> `PERMISSION_DENIED`.
6. **Collection Scraping (`list`)**: Signed-in `attacker_uid` executes `getDocs` on `/users`, `/usernames`, or `/online_matches`. -> `PERMISSION_DENIED`.
7. **Immutable Field Mutation**: Owner updates `/users/{uid}` trying to alter `createdAt`/`uid`, or updates `/online_matches/{matchId}` trying to swap `blancaUid`/`negraUid`. -> `PERMISSION_DENIED`.
8. **Invalid ID Poisoning**: Write `/users/bad$id..with..slash` or `/online_matches/invalid$id` (>128 chars or disallowed chars). -> `PERMISSION_DENIED`.
9. **Orphan Subcollection Write**: Write `/users/no_parent_uid/lessons/u1-l1` without parent user doc, OR write `/online_matches/{matchId}/moves/0` without updating parent `moveCount`. -> `PERMISSION_DENIED`.
10. **Unbounded / Poisoned Arrays & Out-of-Bounds Board Coords**: Update `/users/{uid}` with `completedChallenges: [123]` or 51 items, OR write `/moves/0` with `toRow: 12` (`>= 10`). -> `PERMISSION_DENIED`.
11. **Queue Hijack Without Match (`existsAfter` Bypass Attempt)**: Attacker updates victim's `'waiting'` queue doc to `status: 'matched'` with a non-existent `matchId`. -> `PERMISSION_DENIED`.
12. **Terminal Match State Tampering & Leaderboard Poisoning**: Participant updates `/online_matches/{matchId}` after `status == 'checkmate'` to flip `winnerColor`, OR writes `/leaderboard/{uid}` with `elo: -999`. -> `PERMISSION_DENIED`.
