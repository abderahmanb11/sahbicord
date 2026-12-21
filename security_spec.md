# SahbiCord Firestore Security Specification

## 1. Data Invariants
1. **Admin Authority**: Only the bootstrapped admin (`abdoobenhadi1@gmail.com` with `email_verified == true`) or a UID present in `/admins/{uid}` can rename the server, create/delete channels, generate/delete invites, manage `/allowlist`, or ban/unban members.
2. **Closed Membership Gate**: No verified user can read `/channels`, read/post `/channels/{channelId}/messages`, or join `/voiceRooms` unless they have an active, unbanned `/members/{uid}` document (or are an admin).
3. **Atomic Invite Redemption**: Creating `/members/{uid}` with `joinMethod == 'invite'` requires an existing unused `/invites/{code}` that is atomically updated (`usedBy == request.auth.uid`) in the exact same write batch via `getAfter(...)`.
4. **PII Isolation**: User email addresses are stored exclusively in `/usersPrivate/{uid}` (readable only by owner or admin). Public `/members/{uid}` contains zero PII.
5. **No Self-Assigned Roles or Unbanning**: Members cannot change their own `role`, `banned`, `joinMethod`, `joinRef`, `id`, or `createdAt` fields.
6. **Temporal & Key Integrity**: All `createdAt` / `timestamp` / `lastSeen` / `usedAt` fields must equal `request.time`. All creates enforce `hasAll` + `hasOnly` and all updates enforce `affectedKeys().hasOnly(...)` inside a validation wrapper.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified Admin Email Spoof**: Sign in with `abdoobenhadi1@gmail.com` (`email_verified: false`) -> write `/meta/server` -> DENIED.
2. **Self-Assigned Admin Role**: Member creates `/members/{uid}` with `role: "admin"` and `joinMethod: "invite"` -> DENIED.
3. **Uninvited Join Attempt**: Stranger calls `setDoc(/members/{uid})` without a valid unused invite or allowlist entry -> DENIED.
4. **Invite Reuse Attack**: Second user attempts to update `/invites/A1B2C3` where `usedBy != null` -> DENIED.
5. **Non-Atomic Invite Bypass**: User creates `/members/{uid}` referencing unused invite without updating `/invites/{code}` in the same batch -> DENIED.
6. **Shadow Field Injection**: Member posts message with extra field `isVerified: true` -> DENIED.
7. **Admin Badge Spoof in Message**: Regular member creates message with `isAdmin: true` -> DENIED.
8. **Banned User Message Post**: Banned member posts message to `/channels/general/messages/{id}` -> DENIED.
9. **Client-Spoofed Timestamp**: Create message with `timestamp: new Date('2020-01-01')` instead of `serverTimestamp()` -> DENIED.
10. **PII Scraping**: User A reads `/usersPrivate/{userB}` -> DENIED.
11. **Invite Enumeration**: Regular member lists `/invites` to steal unused codes -> DENIED.
12. **Signal Eavesdropping**: User C lists `/voiceRooms/voice-lounge/signals` where `fromUid`/`toUid` belongs to User A & B -> DENIED.
