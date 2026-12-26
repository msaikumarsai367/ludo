import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export interface FriendEntry {
  uid: string;
  friendCode: string;
  displayName: string;
  handle: string;
  photoURL: string;
}

const VALID_FRIEND_CODE_RE = /^[A-Z0-9-]{4,12}$/;

/**
 * Generates a deterministic, memorable uppercase friend code from a Firebase UID.
 */
export function makeFriendCodeFromUid(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `LV-${suffix}`;
}

export function normalizeFriendCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
}

/**
 * Ensures the signed-in user's non-PII friend code lookup record exists.
 */
export async function publishMyFriendCode(params: {
  uid: string;
  friendCode: string;
  displayName: string;
  handle: string;
  photoURL: string;
}): Promise<void> {
  const code = normalizeFriendCode(params.friendCode);
  if (!VALID_FRIEND_CODE_RE.test(code)) return;
  const path = `friendCodes/${code}`;
  try {
    await setDoc(doc(db, 'friendCodes', code), {
      uid: params.uid,
      friendCode: code,
      displayName: params.displayName.slice(0, 40) || 'Player',
      handle: params.handle.slice(0, 24) || '@player',
      photoURL: (params.photoURL || '').slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not publish friend code:', err);
  }
}

export function subscribeMyFriends(
  myUid: string,
  onData: (friends: FriendEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `users/${myUid}/friends`;
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FriendEntry[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.uid === 'string' && typeof d.friendCode === 'string') {
          list.push({
            uid: d.uid,
            friendCode: d.friendCode,
            displayName: typeof d.displayName === 'string' ? d.displayName : 'Friend',
            handle: typeof d.handle === 'string' ? d.handle : '@friend',
            photoURL: typeof d.photoURL === 'string' ? d.photoURL : '',
          });
        }
      });
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function addFriendByCode(
  myUid: string,
  rawCode: string
): Promise<{ ok: true; friend: FriendEntry } | { ok: false; error: string }> {
  const code = normalizeFriendCode(rawCode);
  if (!VALID_FRIEND_CODE_RE.test(code)) {
    return { ok: false, error: 'Enter a valid friend code like LV-A1B2C3.' };
  }

  try {
    const lookupSnap = await getDoc(doc(db, 'friendCodes', code));
    if (!lookupSnap.exists()) {
      return {
        ok: false,
        error: `No player found with code ${code}. Ask your friend to sign in once and share their code.`,
      };
    }

    const d = lookupSnap.data();
    const friendUid = typeof d.uid === 'string' ? d.uid : '';
    if (!friendUid) {
      return { ok: false, error: 'Friend record is incomplete.' };
    }
    if (friendUid === myUid) {
      return { ok: false, error: "That's your own friend code!" };
    }

    const friend: FriendEntry = {
      uid: friendUid,
      friendCode: code,
      displayName: (typeof d.displayName === 'string' ? d.displayName : 'Friend').slice(0, 40),
      handle: (typeof d.handle === 'string' ? d.handle : '@friend').slice(0, 24),
      photoURL: (typeof d.photoURL === 'string' ? d.photoURL : '').slice(0, 300),
    };

    await setDoc(doc(db, 'users', myUid, 'friends', friendUid), {
      ...friend,
      addedAt: serverTimestamp(),
    });

    return { ok: true, friend };
  } catch (err) {
    console.warn('Add friend error:', err);
    return { ok: false, error: 'Could not add friend. Check your internet and try again.' };
  }
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const path = `users/${myUid}/friends/${friendUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'friends', friendUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
