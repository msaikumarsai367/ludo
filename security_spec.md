# Security Specification — LudoVox

## 1. Data Invariants
- `/users/{userId}` holds private account PII (`email`) and may ONLY be read, created, or updated by `request.auth.uid == userId` with `request.auth.token.email_verified == true`. No `list` scraping allowed.
- `/rooms/{roomId}` stores strictly non-PII public game state (handles, avatars, board steps, turn phase, voice mode).
- `roomId` and `code` must strictly match `^[A-Z0-9\-]+$` with length `3..12`.
- `memberUids` is strictly bounded to `<= 5` entries and every entry must be a string.
- `hostUid` and `createdAt` are immutable on updates; `updatedAt` must always equal `request.time`.
- Once a room's `status` reaches `'finished'`, only a clean rematch reset by a seated member is forbidden—actually terminal state `'finished'` is locked against arbitrary tampering (clients start a fresh room code for rematches or use local rematch).
- `allow list` on `/rooms` enforces `isSignedIn() && (resource.data.isPublic == true || request.auth.uid in resource.data.memberUids)`.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read/write on `/users/u1` → `PERMISSION_DENIED`.
2. User A reading User B's `/users/u2` (PII leak) → `PERMISSION_DENIED`.
3. User A listing `/users` collection → `PERMISSION_DENIED`.
4. Creating `/users/u1` with shadow field `isAdmin: true` → `PERMISSION_DENIED`.
5. Creating `/users/u1` with mismatched `uid: "other"` → `PERMISSION_DENIED`.
6. Unverified email user writing to `/rooms/VOX-999` → `PERMISSION_DENIED`.
7. Creating `/rooms/BAD!!ID` with invalid characters → `PERMISSION_DENIED`.
8. Creating `/rooms/VOX-123` with `memberUids.size() == 6` → `PERMISSION_DENIED`.
9. Client forging `createdAt` / `updatedAt` instead of `request.time` → `PERMISSION_DENIED`.
10. Non-member updating board tokens on an active match → `PERMISSION_DENIED`.
11. Updating a room whose `status == 'finished'` → `PERMISSION_DENIED`.
12. Shadow update injecting `bonusCoins: 9999` into `/rooms/VOX-123` → `PERMISSION_DENIED`.
