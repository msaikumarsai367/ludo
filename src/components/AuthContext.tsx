import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { makeFriendCodeFromUid, publishMyFriendCode } from '../game/friendsService';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string;
  email: string;
  photoURL: string;
  friendCode: string;
  wins: number;
  matchesPlayed: number;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeHandle(displayName: string, email: string): string {
  const base = (displayName || email.split('@')[0] || 'player')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 16);
  return `@${base || 'player'}`;
}

function clampStr(value: string, max: number, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
}

function safePhotoUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  return trimmed.length <= 300 ? trimmed : '';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const inFlightSyncRef = useRef<Map<string, Promise<void>>>(new Map());

  const syncProfile = (firebaseUser: User): Promise<void> => {
    const uid = firebaseUser.uid;
    const existingPromise = inFlightSyncRef.current.get(uid);
    if (existingPromise) return existingPromise;

    const displayName = clampStr(firebaseUser.displayName || 'Player', 40, 'Player');
    const email = clampStr(firebaseUser.email || '', 120, 'player@ludovox.app');
    const handle = clampStr(makeHandle(displayName, email), 24, '@player');
    const photoURL = safePhotoUrl(firebaseUser.photoURL);
    const derivedFriendCode = makeFriendCodeFromUid(uid);

    // If token isn't verified yet, set a local fallback without issuing a denied write
    if (!firebaseUser.emailVerified) {
      setProfile({
        uid,
        displayName,
        handle,
        email,
        photoURL,
        friendCode: derivedFriendCode,
        wins: 0,
        matchesPlayed: 0,
      });
      return Promise.resolve();
    }

    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);

    const task = (async () => {
      let currentOp: OperationType = OperationType.GET;
      try {
        await firebaseUser.getIdToken();
        const synced = await runTransaction(db, async (tx) => {
          currentOp = OperationType.GET;
          const snap = await tx.get(ref);

          if (!snap.exists()) {
            currentOp = OperationType.CREATE;
            tx.set(ref, {
              uid,
              displayName,
              handle,
              email,
              photoURL,
              friendCode: derivedFriendCode,
              wins: 0,
              matchesPlayed: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return {
              uid,
              displayName,
              handle,
              email,
              photoURL,
              friendCode: derivedFriendCode,
              wins: 0,
              matchesPlayed: 0,
            };
          }

          const data = snap.data();
          const existingWins = typeof data.wins === 'number' ? data.wins : 0;
          const existingMatches = typeof data.matchesPlayed === 'number' ? data.matchesPlayed : 0;
          const nextName = typeof data.displayName === 'string' ? data.displayName : displayName;
          const nextHandle = typeof data.handle === 'string' ? data.handle : handle;
          const nextEmail = typeof data.email === 'string' ? data.email : email;
          const nextPhoto = typeof data.photoURL === 'string' ? data.photoURL : photoURL;
          const nextFriendCode =
            typeof data.friendCode === 'string' && data.friendCode.length >= 4
              ? data.friendCode
              : derivedFriendCode;

          // Only update when Google profile fields or friendCode actually need syncing
          const hasCoreFields =
            typeof data.uid === 'string' &&
            typeof data.email === 'string' &&
            data.createdAt != null &&
            typeof data.wins === 'number' &&
            typeof data.matchesPlayed === 'number';

          if (
            hasCoreFields &&
            (data.displayName !== displayName ||
              (photoURL && data.photoURL !== photoURL) ||
              data.friendCode !== nextFriendCode)
          ) {
            currentOp = OperationType.UPDATE;
            tx.update(ref, {
              displayName,
              photoURL,
              friendCode: nextFriendCode,
              updatedAt: serverTimestamp(),
            });
            return {
              uid,
              displayName,
              handle: nextHandle,
              email: nextEmail,
              photoURL,
              friendCode: nextFriendCode,
              wins: existingWins,
              matchesPlayed: existingMatches,
            };
          }

          return {
            uid,
            displayName: nextName,
            handle: nextHandle,
            email: nextEmail,
            photoURL: nextPhoto,
            friendCode: nextFriendCode,
            wins: existingWins,
            matchesPlayed: existingMatches,
          };
        });

        await publishMyFriendCode({
          uid: synced.uid,
          friendCode: synced.friendCode,
          displayName: synced.displayName,
          handle: synced.handle,
          photoURL: synced.photoURL,
        });

        if (auth.currentUser?.uid === uid) {
          setProfile(synced);
        }
      } catch (err) {
        console.warn('Profile sync warning:', err);
        if (auth.currentUser?.uid === uid) {
          setProfile((prev) =>
            prev ?? {
              uid,
              displayName,
              handle,
              email,
              photoURL,
              friendCode: derivedFriendCode,
              wins: 0,
              matchesPlayed: 0,
            }
          );
        }
        handleFirestoreError(err, currentOp, path);
      } finally {
        inFlightSyncRef.current.delete(uid);
      }
    })();

    inFlightSyncRef.current.set(uid, task);
    return task;
  };

  useEffect(() => {
    getRedirectResult(auth)
      .then((result) => {
        if (result?.user) {
          syncProfile(result.user).catch(() => {});
        }
      })
      .catch((err: unknown) => {
        const code = (err as { code?: string })?.code ?? '';
        if (code === 'auth/unauthorized-domain') {
          setAuthError(
            `This domain (${window.location.hostname}) isn't authorized for Google Sign-In yet. Add it in Firebase Authentication → Settings → Authorized domains.`
          );
        } else if (code && code !== 'auth/popup-closed-by-user') {
          setAuthError(`Google sign-in failed (${code}).`);
        }
      });

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        syncProfile(nextUser).catch(() => {});
      } else {
        setProfile(null);
      }
    });
    return unsub;
  }, []);

  const signInWithGoogle = async (): Promise<boolean> => {
    setAuthError('');
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        await syncProfile(result.user).catch(() => {});
      }
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      const msg = err instanceof Error ? err.message : '';

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        msg.includes('popup-blocked')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return true;
        } catch (redirectErr: unknown) {
          const rCode = (redirectErr as { code?: string })?.code ?? '';
          if (rCode === 'auth/unauthorized-domain') {
            setAuthError(
              `Add ${window.location.hostname} in Firebase Authentication → Settings → Authorized domains.`
            );
          } else {
            setAuthError(
              rCode
                ? `Sign-in redirect failed (${rCode}). Please open this link in Chrome or Safari.`
                : 'Popup blocked. Please open this link in Chrome or Safari and try again.'
            );
          }
          return false;
        }
      }

      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in cancelled.');
      } else if (code === 'auth/cancelled-popup-request') {
        // Ignore rapid duplicate clicks
      } else if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setAuthError(
          `Add "${window.location.hostname}" to Firebase Authentication → Settings → Authorized domains to enable Google login here.`
        );
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setAuthError('No internet connection. Check your network and try again.');
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError('Google Sign-In is disabled in Firebase Authentication settings.');
      } else if (code === 'auth/web-storage-unsupported') {
        setAuthError('Browser storage is blocked. Enable cookies or open in Chrome/Safari.');
      } else {
        setAuthError(
          code
            ? `Google sign-in failed (${code}). Please try again.`
            : 'Google sign-in failed. Please try again.'
        );
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    setAuthError('');
    await signOut(auth);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await syncProfile(auth.currentUser).catch(() => {});
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signOutUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
