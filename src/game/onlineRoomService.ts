import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { ASSETS, DEFAULT_SEATS, DIFFICULTY_META } from '../data/assets';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { getTurnOrder } from './ludoEngine';
import type {
  GameDifficulty,
  GameMode,
  LudoGameState,
  PlayerCount,
  PlayerSeat,
  RoomConfig,
  SeatColor,
  TokenState,
  TurnPhase,
  VoiceMode,
} from './types';
import type { UserProfile } from '../components/AuthContext';

export const MAX_OFFLINE_LIVES = 5;

export interface OnlineSeatDoc {
  uid: string;
  name: string;
  handle: string;
  avatarUrl: string;
  isBot: boolean;
  isMuted: boolean;
  isReady: boolean;
}

export interface OnlineRoomDoc {
  code: string;
  name: string;
  hostUid: string;
  hostHandle: string;
  isPublic: boolean;
  status: 'waiting' | 'playing' | 'finished';
  mode: GameMode;
  playerCount: PlayerCount;
  voiceMode: VoiceMode;
  turnSeconds: number;
  difficulty?: GameDifficulty;
  currentTurn: SeatColor;
  diceValue: number;
  phase: 'ROLL' | 'MOVE' | 'GAME_OVER';
  hasRolled: boolean;
  consecutiveSixes: number;
  winner: string;
  lastEvent: string;
  lastMoveId: number;
  lastMovedSeat: string;
  lastMovedTokenId: string;
  lastMovedSteps: number;
  memberUids: string[];
  seats: Record<string, OnlineSeatDoc>;
  tokens: Record<string, number[]>;
  scores: Record<string, number>;
  captures: Record<string, number>;
  lives?: Record<string, number>;
  absentSeats?: Record<string, boolean>;
  turnDeadline?: number;
}

const VALID_CODE_RE = /^[A-Z0-9-]+$/;

export function sanitizeRoomCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  if (cleaned.length >= 3 && VALID_CODE_RE.test(cleaned)) return cleaned;
  return `VOX-${Math.floor(100 + Math.random() * 899)}`;
}

function defaultTokensMap(mode: GameMode): Record<string, number[]> {
  const startStep = mode === 'quick' ? 0 : -1;
  return {
    blue: [startStep, -1, -1, -1],
    red: [startStep, -1, -1, -1],
    green: [startStep, -1, -1, -1],
    amber: [startStep, -1, -1, -1],
    purple: [startStep, -1, -1, -1],
  };
}

export function onlineDocToRoomConfig(docData: OnlineRoomDoc, currentUid?: string): RoomConfig {
  const seatsList: PlayerSeat[] = DEFAULT_SEATS.map((fallback) => {
    const remote = docData.seats[fallback.seat];
    if (!remote || !remote.uid) {
      return {
        ...fallback,
        isEmpty: true,
        isHost: false,
        isHuman: false,
        isBot: false,
        isMuted: true,
        isSpeaking: false,
        isReady: false,
        score: 0,
        captures: 0,
      };
    }
    return {
      seat: fallback.seat,
      name: remote.name || fallback.name,
      handle: remote.handle || fallback.handle,
      avatarUrl: remote.avatarUrl || fallback.avatarUrl,
      isHuman: !!currentUid && remote.uid === currentUid,
      isHost: remote.uid !== '' && remote.uid === docData.hostUid,
      isBot: false,
      isEmpty: false,
      isMuted: remote.isMuted,
      isSpeaking: false,
      isReady: remote.isReady,
      score: docData.scores[fallback.seat] ?? 0,
      captures: docData.captures[fallback.seat] ?? 0,
    };
  });

  return {
    code: docData.code,
    name: docData.name,
    mode: docData.mode,
    playerCount: docData.playerCount,
    voiceMode: docData.voiceMode,
    difficulty: docData.difficulty ?? 'medium',
    turnSeconds: docData.turnSeconds,
    seats: seatsList,
  };
}

export function getActiveOnlineTurnOrder(docData: OnlineRoomDoc): SeatColor[] {
  const order = getTurnOrder(docData.playerCount);
  const absent = docData.absentSeats ?? {};
  return order.filter((seat) => {
    const s = docData.seats[seat];
    return !!s && s.uid.length > 0 && !absent[seat];
  });
}

export function tokensRecordFromSteps(stepsMap: Record<string, number[]>): Record<SeatColor, TokenState[]> {
  const seats: SeatColor[] = ['blue', 'red', 'green', 'amber', 'purple'];
  const result = {} as Record<SeatColor, TokenState[]>;
  for (const seat of seats) {
    const arr = stepsMap[seat] ?? [-1, -1, -1, -1];
    result[seat] = [0, 1, 2, 3].map((index) => ({
      id: `${seat}-${index}`,
      seat,
      index,
      step: typeof arr[index] === 'number' ? arr[index] : -1,
    }));
  }
  return result;
}

export function stepsMapFromTokens(tokens: Record<SeatColor, TokenState[]>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const seat of ['blue', 'red', 'green', 'amber', 'purple'] as SeatColor[]) {
    out[seat] = (tokens[seat] ?? []).slice(0, 4).map((t) => t.step);
  }
  return out;
}

export async function createOnlineRoom(params: {
  code: string;
  name: string;
  mode: GameMode;
  playerCount: PlayerCount;
  voiceMode: VoiceMode;
  difficulty: GameDifficulty;
  turnSeconds?: number;
  host: UserProfile;
}): Promise<OnlineRoomDoc> {
  const code = sanitizeRoomCode(params.code);
  const effectiveMode: GameMode =
    params.playerCount === 5 && params.mode === '2v2' ? 'classic' : params.mode;
  const path = `rooms/${code}`;
  const rawSec = params.turnSeconds ?? DIFFICULTY_META[params.difficulty].turnSeconds;
  const turnSeconds = Math.min(120, Math.max(15, Math.round(rawSec)));

  const seats: Record<string, OnlineSeatDoc> = {
    blue: {
      uid: params.host.uid,
      name: params.host.displayName.slice(0, 24),
      handle: params.host.handle.slice(0, 24),
      avatarUrl: params.host.photoURL || ASSETS.avatarArjun,
      isBot: false,
      isMuted: false,
      isReady: true,
    },
  };

  const payload: OnlineRoomDoc = {
    code,
    name: (params.name.trim() || 'Friends Voice Room').slice(0, 40),
    hostUid: params.host.uid,
    hostHandle: params.host.handle.slice(0, 24),
    isPublic: false,
    status: 'waiting',
    mode: effectiveMode,
    playerCount: params.playerCount,
    voiceMode: params.voiceMode,
    difficulty: params.difficulty,
    turnSeconds,
    currentTurn: 'blue',
    diceValue: 6,
    phase: 'ROLL',
    hasRolled: false,
    consecutiveSixes: 0,
    winner: '',
    lastEvent: `${params.host.handle} opened the room`,
    lastMoveId: 0,
    lastMovedSeat: '',
    lastMovedTokenId: '',
    lastMovedSteps: 0,
    memberUids: [params.host.uid],
    seats,
    tokens: defaultTokensMap(effectiveMode),
    scores: { blue: 0, red: 0, green: 0, amber: 0, purple: 0 },
    captures: { blue: 0, red: 0, green: 0, amber: 0, purple: 0 },
    lives: { blue: MAX_OFFLINE_LIVES },
    absentSeats: {},
    turnDeadline: 0,
  };

  try {
    await setDoc(doc(db, 'rooms', code), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function joinOnlineRoomByCode(
  rawCode: string,
  user: UserProfile
): Promise<{ doc: OnlineRoomDoc; mySeat: SeatColor } | null> {
  const code = sanitizeRoomCode(rawCode);
  const path = `rooms/${code}`;
  const ref = doc(db, 'rooms', code);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as OnlineRoomDoc;

    const order = getTurnOrder(data.playerCount);
    const existingSeat = order.find((seat) => data.seats[seat]?.uid === user.uid);
    if (existingSeat) {
      return { doc: data, mySeat: existingSeat };
    }

    if (data.status !== 'waiting') {
      return null;
    }

    const openSeat = order.find((seat) => !data.seats[seat] || !data.seats[seat].uid);
    if (!openSeat) return null;

    const updatedSeats = {
      ...data.seats,
      [openSeat]: {
        uid: user.uid,
        name: user.displayName.slice(0, 24),
        handle: user.handle.slice(0, 24),
        avatarUrl: user.photoURL || ASSETS.avatarMaya,
        isBot: false,
        isMuted: false,
        isReady: true,
      },
    };
    const updatedMembers = [...data.memberUids, user.uid].slice(0, 5);
    const updatedLives: Record<string, number> = {
      ...(data.lives ?? {}),
      [openSeat]: MAX_OFFLINE_LIVES,
    };

    await updateDoc(ref, {
      memberUids: updatedMembers,
      seats: updatedSeats,
      lives: updatedLives,
      lastEvent: `${user.handle} joined the room`,
      updatedAt: serverTimestamp(),
    });

    return {
      doc: { ...data, memberUids: updatedMembers, seats: updatedSeats, lives: updatedLives },
      mySeat: openSeat,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateOnlineRoomConfig(
  code: string,
  patch: Partial<
    Pick<
      OnlineRoomDoc,
      'mode' | 'playerCount' | 'voiceMode' | 'turnSeconds' | 'difficulty' | 'seats' | 'tokens' | 'lastEvent'
    >
  >
): Promise<void> {
  const path = `rooms/${code}`;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateOnlineDifficulty(
  code: string,
  difficulty: GameDifficulty
): Promise<void> {
  const path = `rooms/${code}`;
  const turnSeconds = DIFFICULTY_META[difficulty].turnSeconds;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      difficulty,
      turnSeconds,
      lastEvent: `Turn clock set to ${turnSeconds >= 120 ? '2m' : `${turnSeconds}s`} (${DIFFICULTY_META[difficulty].label})`,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateOnlineTurnSeconds(
  code: string,
  turnSeconds: number
): Promise<void> {
  const path = `rooms/${code}`;
  const clamped = Math.min(120, Math.max(15, Math.round(turnSeconds)));
  try {
    await updateDoc(doc(db, 'rooms', code), {
      turnSeconds: clamped,
      lastEvent: `Dice time set to ${clamped >= 120 ? '2m' : clamped === 60 ? '1m' : `${clamped}s`}`,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Starts a real online Ludo match with ONLY the human players who joined.
 * Absent/empty seats are left empty (NO bots added) and skipped during turns.
 */
export async function startOnlineMatch(roomDoc: OnlineRoomDoc): Promise<void> {
  const path = `rooms/${roomDoc.code}`;
  const order = getTurnOrder(roomDoc.playerCount);
  const humanSeats = order.filter((seat) => !!roomDoc.seats[seat]?.uid);
  const seatedLives: Record<string, number> = {};
  const cleanedSeats: Record<string, OnlineSeatDoc> = {};

  for (const seat of humanSeats) {
    cleanedSeats[seat] = { ...roomDoc.seats[seat], isBot: false };
    seatedLives[seat] = MAX_OFFLINE_LIVES;
  }

  const firstTurn: SeatColor = humanSeats[0] ?? 'blue';
  const turnSeconds = roomDoc.turnSeconds >= 15 && roomDoc.turnSeconds <= 120 ? roomDoc.turnSeconds : 60;
  const turnDeadline = Date.now() + turnSeconds * 1000;

  try {
    await updateDoc(doc(db, 'rooms', roomDoc.code), {
      status: 'playing',
      currentTurn: firstTurn,
      seats: cleanedSeats,
      lives: seatedLives,
      absentSeats: {},
      turnSeconds,
      turnDeadline,
      tokens: defaultTokensMap(roomDoc.mode),
      lastEvent:
        humanSeats.length === 1
          ? 'Match started (waiting players skipped)'
          : `Match started with ${humanSeats.length} players!`,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pushOnlineMove(
  code: string,
  gameState: LudoGameState,
  turnSeconds: number,
  moveMeta?: {
    lastMoveId: number;
    lastMovedSeat: SeatColor;
    lastMovedTokenId: string;
    lastMovedSteps: number;
  }
): Promise<void> {
  const path = `rooms/${code}`;
  const phase: Exclude<TurnPhase, 'ANIMATING'> =
    gameState.phase === 'ANIMATING' ? 'MOVE' : gameState.phase;
  const payload: Record<string, unknown> = {
    status: gameState.phase === 'GAME_OVER' ? 'finished' : 'playing',
    currentTurn: gameState.currentTurn,
    diceValue: gameState.diceValue,
    phase,
    hasRolled: gameState.hasRolled,
    consecutiveSixes: Math.min(3, gameState.consecutiveSixes),
    winner: gameState.winner ?? '',
    lastEvent: gameState.lastEvent.slice(0, 140),
    tokens: stepsMapFromTokens(gameState.tokens),
    scores: gameState.scores,
    captures: gameState.captures,
    turnDeadline: gameState.phase === 'GAME_OVER' ? 0 : Date.now() + turnSeconds * 1000,
    updatedAt: serverTimestamp(),
  };

  if (moveMeta) {
    payload.lastMoveId = moveMeta.lastMoveId;
    payload.lastMovedSeat = moveMeta.lastMovedSeat;
    payload.lastMovedTokenId = moveMeta.lastMovedTokenId;
    payload.lastMovedSteps = Math.min(6, Math.max(0, moveMeta.lastMovedSteps));
  }

  try {
    await updateDoc(doc(db, 'rooms', code), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Deducts 1 offline/timeout life (starting from 5) when a player misses their
 * 15s/20s turn. When lives reach 0, marks the seat absent (skipped, no bot)
 * and declares the last active player winner if only 1 remains.
 */
export async function passOfflineTurn(params: {
  roomDoc: OnlineRoomDoc;
  timedOutSeat: SeatColor;
  timedOutName: string;
  nextLives: Record<string, number>;
  nextAbsent: Record<string, boolean>;
  nextTurn: SeatColor;
  winnerSeat: SeatColor | null;
}): Promise<void> {
  const { roomDoc, timedOutSeat, timedOutName, nextLives, nextAbsent, nextTurn, winnerSeat } = params;
  const remaining = nextLives[timedOutSeat] ?? 0;
  const path = `rooms/${roomDoc.code}`;
  const turnSeconds = roomDoc.turnSeconds >= 15 && roomDoc.turnSeconds <= 120 ? roomDoc.turnSeconds : 60;

  const lastEvent = winnerSeat
    ? `${timedOutName} ran out of lives — ${winnerSeat} wins!`
    : remaining <= 0
    ? `${timedOutName} out (0/5 lives) — skipped!`
    : `${timedOutName} missed turn (${remaining}/${MAX_OFFLINE_LIVES} lives left)`;

  try {
    await updateDoc(doc(db, 'rooms', roomDoc.code), {
      status: winnerSeat ? 'finished' : 'playing',
      phase: winnerSeat ? 'GAME_OVER' : 'ROLL',
      winner: winnerSeat ?? '',
      currentTurn: winnerSeat ?? nextTurn,
      hasRolled: false,
      consecutiveSixes: 0,
      lives: nextLives,
      absentSeats: nextAbsent,
      turnDeadline: winnerSeat ? 0 : Date.now() + turnSeconds * 1000,
      lastEvent: lastEvent.slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not pass timed-out turn:', err);
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeOnlineRoom(
  code: string,
  onData: (room: OnlineRoomDoc | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `rooms/${code}`;
  return onSnapshot(
    doc(db, 'rooms', code),
    (snap) => {
      onData(snap.exists() ? (snap.data() as OnlineRoomDoc) : null);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

/**
 * Subscribe only to rooms the current user is seated in (never global lobbies).
 */
export function subscribeMyRooms(
  myUid: string,
  onData: (rooms: OnlineRoomDoc[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'rooms';
  const q = query(collection(db, path), where('memberUids', 'array-contains', myUid), limit(10));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: OnlineRoomDoc[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as OnlineRoomDoc;
        if (d.status !== 'finished') list.push(d);
      });
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function recordMatchOutcome(uid: string, didWin: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      matchesPlayed: increment(1),
      ...(didWin ? { wins: increment(1) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not update match stats:', err);
  }
}
