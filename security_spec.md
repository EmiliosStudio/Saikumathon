# Security Specification — Saikumathon Firestore Rules

## 1. Data Invariants
1. **Owner-Only PII Isolation (`/users/{userId}`)**: User documents containing `email` and `avatarUrl` can ONLY be read (`get`) and written (`create`, `update`) by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Blanket `list` is forbidden.
2. **Relational Subcollection Gate (`/users/{userId}/lessons/{lessonId}`)**: A lesson completion record cannot exist without a parent `/users/{userId}` document verified via `exists(/databases/$(database)/documents/users/$(userId))`, and `uid` must equal `request.auth.uid`.
3. **Immutable Identity & Creation Timestamp**: `uid` and `createdAt` cannot be modified after creation (`incoming().uid == existing().uid && incoming().createdAt == existing().createdAt`).
4. **Server Timestamps**: `createdAt` on create and `updatedAt` / `completedAt` on write MUST equal `request.time`.
5. **No PII in Public Collections**: `/usernames/{usernameLower}` contains only `{ uid, username, createdAt, updatedAt }` (`list` forbidden); `/leaderboard/{userId}` contains only `{ uid, username, avatarUrl, elo, wins, xp, updatedAt }` (`list` explicitly constrained to `resource.data.elo is int && resource.data.elo >= 0`).
6. **Strict Schema & Bounds**: All strings have `.size()` caps, IDs match `^[a-zA-Z0-9_\\-.]+$`, `completedChallenges` is bounded to `<= 50` entries with first-element type checks, and no extra shadow fields are allowed (`hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on User Create**: Write `/users/victim_uid` while signed in as `attacker_uid` with `{ uid: "victim_uid", ... }`. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection (User Create)**: Write `/users/attacker_uid` with valid fields plus ghost key `{ isAdmin: true }`. -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` writes `/users/attacker_uid`. -> `PERMISSION_DENIED`.
4. **Client Timestamp Forgery**: Write `/users/attacker_uid` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Signed-in `attacker_uid` executes `getDoc(/users/victim_uid)` to steal `email`. -> `PERMISSION_DENIED`.
6. **User Collection Scraping (`list`)**: Signed-in `attacker_uid` executes `getDocs(collection(db, "users"))`. -> `PERMISSION_DENIED`.
7. **Immutable `createdAt` / `uid` Mutation**: Owner updates `/users/attacker_uid` trying to alter `createdAt` or `uid`. -> `PERMISSION_DENIED`.
8. **Invalid ID Poisoning**: Write `/users/bad$id..with..slash` or >128 chars. -> `PERMISSION_DENIED`.
9. **Orphan Lesson Write**: Write `/users/no_parent_uid/lessons/u1-l1` when `/users/no_parent_uid` does not exist. -> `PERMISSION_DENIED`.
10. **Unbounded / Poisoned `completedChallenges` Array**: Update `/users/attacker_uid` with `completedChallenges: [123]` (non-string) or 51 items. -> `PERMISSION_DENIED`.
11. **Username Hijack / Scraping**: `list` on `/usernames` OR update `/usernames/taken_name` owned by `victim_uid`. -> `PERMISSION_DENIED`.
12. **Leaderboard Value Poisoning**: Update `/leaderboard/attacker_uid` with `elo: -999` or `elo: "hacked"` or shadow field `role: "admin"`. -> `PERMISSION_DENIED`.
