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
import { ASSETS, DEFAULT_SEATS, DIFFICULTY_META, MODE_LABELS } from '../data/assets';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { getTurnOrder } from './ludoEngine';
import type {
  GameDifficulty,
  GameMode,
  LobbyTable,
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
    if (!remote) {
      return {
        ...fallback,
        isEmpty: true,
        isHost: false,
        isHuman: false,
        isBot: true,
      };
    }
    const isOccupied = remote.uid.length > 0 || remote.isBot;
    return {
      seat: fallback.seat,
      name: remote.name || fallback.name,
      handle: remote.handle || fallback.handle,
      avatarUrl: remote.avatarUrl || fallback.avatarUrl,
      isHuman: !!currentUid && remote.uid === currentUid,
      isHost: remote.uid !== '' && remote.uid === docData.hostUid,
      isBot: remote.isBot,
      isEmpty: !isOccupied,
      isMuted: remote.isMuted,
      isSpeaking: !remote.isMuted,
      isReady: remote.isReady,
      score: docData.scores[fallback.seat] ?? fallback.score,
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

export function onlineDocToLobbyTable(docData: OnlineRoomDoc): LobbyTable {
  const order = getTurnOrder(docData.playerCount);
  const filled = order.filter((seat) => {
    const s = docData.seats[seat];
    return !!s && (s.uid.length > 0 || s.isBot);
  });

  return {
    id: `online-${docData.code}`,
    code: docData.code,
    name: docData.name,
    hostHandle: docData.hostHandle,
    mode: docData.mode,
    modeLabel: `${docData.playerCount}P ${MODE_LABELS[docData.mode].title}`,
    playerCount: docData.playerCount,
    voiceMode: docData.voiceMode,
    difficulty: docData.difficulty ?? 'medium',
    turnSeconds: docData.turnSeconds,
    filledSeats: filled.length > 0 ? filled : ['blue'],
    description: `Live · Host ${docData.hostHandle} · ${docData.status === 'playing' ? 'In game' : 'Waiting'}`,
  };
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
  isPublic: boolean;
  host: UserProfile;
}): Promise<OnlineRoomDoc> {
  const code = sanitizeRoomCode(params.code);
  const effectiveMode: GameMode =
    params.playerCount === 5 && params.mode === '2v2' ? 'classic' : params.mode;
  const path = `rooms/${code}`;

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
    name: (params.name.trim() || 'Online Voice Table').slice(0, 40),
    hostUid: params.host.uid,
    hostHandle: params.host.handle.slice(0, 24),
    isPublic: params.isPublic,
    status: 'waiting',
    mode: effectiveMode,
    playerCount: params.playerCount,
    voiceMode: params.voiceMode,
    difficulty: params.difficulty,
    turnSeconds: DIFFICULTY_META[params.difficulty].turnSeconds,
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

    // Already seated? Return existing seat cleanly
    const order = getTurnOrder(data.playerCount);
    const existingSeat = order.find((seat) => data.seats[seat]?.uid === user.uid);
    if (existingSeat) {
      return { doc: data, mySeat: existingSeat };
    }

    if (data.status !== 'waiting') {
      return null;
    }

    // Find first open seat not occupied by a human
    const openSeat = order.find((seat) => !data.seats[seat] || (!data.seats[seat].uid && !data.seats[seat].isBot));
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

    await updateDoc(ref, {
      memberUids: updatedMembers,
      seats: updatedSeats,
      lastEvent: `${user.handle} joined the table`,
      updatedAt: serverTimestamp(),
    });

    return {
      doc: { ...data, memberUids: updatedMembers, seats: updatedSeats },
      mySeat: openSeat,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function addBotToOnlineRoom(
  roomDoc: OnlineRoomDoc,
  seat: SeatColor
): Promise<void> {
  const fallback = DEFAULT_SEATS.find((s) => s.seat === seat);
  if (!fallback) return;
  const path = `rooms/${roomDoc.code}`;
  try {
    await updateDoc(doc(db, 'rooms', roomDoc.code), {
      seats: {
        ...roomDoc.seats,
        [seat]: {
          uid: '',
          name: fallback.name,
          handle: fallback.handle,
          avatarUrl: fallback.avatarUrl,
          isBot: true,
          isMuted: false,
          isReady: true,
        },
      },
      lastEvent: `${fallback.handle} added to seat`,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateOnlineRoomConfig(
  code: string,
  patch: Partial<Pick<OnlineRoomDoc, 'mode' | 'playerCount' | 'voiceMode' | 'turnSeconds' | 'difficulty' | 'seats' | 'tokens' | 'lastEvent'>>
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
  try {
    await updateDoc(doc(db, 'rooms', code), {
      difficulty,
      turnSeconds: DIFFICULTY_META[difficulty].turnSeconds,
      lastEvent: `Difficulty set to ${DIFFICULTY_META[difficulty].label}`,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function startOnlineMatch(roomDoc: OnlineRoomDoc): Promise<void> {
  const path = `rooms/${roomDoc.code}`;
  // Auto-fill any empty seats with friendly bots so the table is ready immediately
  const order = getTurnOrder(roomDoc.playerCount);
  const filledSeats: Record<string, OnlineSeatDoc> = { ...roomDoc.seats };
  for (const seat of order) {
    if (!filledSeats[seat]) {
      const fb = DEFAULT_SEATS.find((s) => s.seat === seat)!;
      filledSeats[seat] = {
        uid: '',
        name: fb.name,
        handle: fb.handle,
        avatarUrl: fb.avatarUrl,
        isBot: true,
        isMuted: seat === 'green',
        isReady: true,
      };
    }
  }

  try {
    await updateDoc(doc(db, 'rooms', roomDoc.code), {
      status: 'playing',
      seats: filledSeats,
      tokens: defaultTokensMap(roomDoc.mode),
      lastEvent: 'Online match started!',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pushOnlineMove(
  code: string,
  gameState: LudoGameState,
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

export function subscribePublicLobbies(
  onData: (rooms: OnlineRoomDoc[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'rooms';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(25));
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
