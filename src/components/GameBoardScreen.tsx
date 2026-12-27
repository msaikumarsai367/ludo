import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AudioLines,
  Check,
  Heart,
  MessageSquare,
  Mic,
  MicOff,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ASSETS,
  BOT_LINES,
  DIFFICULTY_META,
  DIFFICULTY_ORDER,
  formatTurnSeconds,
  MODE_LABELS,
  QUICK_REACTIONS,
  SEAT_META,
  TURN_TIME_OPTIONS,
} from '../data/assets';
import {
  chooseBestBotMove,
  cloneTokens,
  countFinished,
  createInitialGameState,
  finalizeTokenMove,
  getLegalTokenIds,
  getNextTurn,
  getTokenCoord4P,
  getTokenTrackIndex,
  rollDiceValue,
  SAFE_COORDS,
} from '../game/ludoEngine';
import {
  getActiveOnlineTurnOrder,
  MAX_OFFLINE_LIVES,
  tokensRecordFromSteps,
  type OnlineRoomDoc,
} from '../game/onlineRoomService';
import type { RoomChatMessage } from '../game/roomChatService';
import { sound } from '../game/sound';
import { voiceEngine, type MicStatus } from '../game/voiceEngine';
import { voiceRoomManager, type VoiceRoomSnapshot } from '../game/voiceRoomManager';
import type {
  GameDifficulty,
  LudoGameState,
  RoomConfig,
  SeatColor,
  TokenState,
  VoiceMode,
  VoiceSettings,
} from '../game/types';
import { Avatar } from './Avatar';
import { DiceFace } from './DiceFace';
import { GameChatSheet } from './GameChatSheet';
import { InviteShareSheet } from './InviteShareSheet';
import { PentagonBoard5P } from './PentagonBoard5P';
import { TokenSvg } from './TokenSvg';
import { VoiceClaritySheet } from './VoiceClaritySheet';

interface GameBoardScreenProps {
  room: RoomConfig;
  initialPreset: 'fresh' | 'midmatch';
  voiceSettings: VoiceSettings;
  micStatus: MicStatus;
  micLevel: number;
  micError?: string;
  voiceSnap?: VoiceRoomSnapshot;
  onlineDoc?: OnlineRoomDoc | null;
  mySeat?: SeatColor;
  myUid?: string;
  isHost?: boolean;
  chatMessages?: RoomChatMessage[];
  unreadChatCount?: number;
  onChatOpenChange?: (open: boolean) => void;
  onSendChatMessage?: (text: string) => Promise<void> | void;
  onVoiceSettingsChange: (next: VoiceSettings) => void;
  onToggleLiveMic: () => void;
  onEnsureMicLive?: () => Promise<MicStatus>;
  onTogglePeerMute?: (seat: SeatColor, muted: boolean) => void;
  onUpdateRoom: (updater: (prev: RoomConfig) => RoomConfig) => void;
  onPushOnlineMove?: (
    state: LudoGameState,
    moveMeta?: {
      lastMoveId: number;
      lastMovedSeat: SeatColor;
      lastMovedTokenId: string;
      lastMovedSteps: number;
    }
  ) => void;
  onPassOfflineTurn?: (params: {
    timedOutSeat: SeatColor;
    timedOutName: string;
    nextLives: Record<string, number>;
    nextAbsent: Record<string, boolean>;
    nextTurn: SeatColor;
    winnerSeat: SeatColor | null;
  }) => void;
  onPlayAgainNewRoom?: () => void;
  onRecordOutcome?: (didWin: boolean) => void;
  onChangeDifficulty?: (difficulty: GameDifficulty) => void;
  onChangeTurnSeconds?: (turnSeconds: number) => void;
  onLeave: () => void;
  onBackToRoom: () => void;
}

function randomLine(key: keyof typeof BOT_LINES): string {
  const arr = BOT_LINES[key];
  return arr[Math.floor(Math.random() * arr.length)];
}

export function GameBoardScreen({
  room,
  initialPreset,
  voiceSettings,
  micStatus,
  micLevel,
  micError = '',
  voiceSnap,
  onlineDoc = null,
  mySeat = 'blue',
  myUid,
  isHost = true,
  chatMessages = [],
  unreadChatCount = 0,
  onChatOpenChange,
  onSendChatMessage,
  onVoiceSettingsChange,
  onToggleLiveMic,
  onEnsureMicLive,
  onTogglePeerMute,
  onUpdateRoom,
  onPushOnlineMove,
  onPassOfflineTurn,
  onPlayAgainNewRoom,
  onRecordOutcome,
  onChangeDifficulty,
  onChangeTurnSeconds,
  onLeave,
  onBackToRoom,
}: GameBoardScreenProps) {
  const isOnline = !!onlineDoc;
  const [game, setGame] = useState<LudoGameState>(() => {
    const base = createInitialGameState(
      room.mode,
      isOnline ? 'fresh' : initialPreset,
      room.playerCount
    );
    if (!onlineDoc) return base;
    const remoteTokens = tokensRecordFromSteps(onlineDoc.tokens);
    const activeOrder = getActiveOnlineTurnOrder(onlineDoc);
    const legal =
      onlineDoc.phase === 'MOVE' && onlineDoc.currentTurn === mySeat
        ? getLegalTokenIds(remoteTokens, onlineDoc.currentTurn, onlineDoc.diceValue, base.finalStep)
        : [];
    return {
      ...base,
      turnOrder: activeOrder.length > 0 ? activeOrder : base.turnOrder,
      currentTurn: onlineDoc.currentTurn,
      diceValue: onlineDoc.diceValue,
      phase: onlineDoc.phase,
      hasRolled: onlineDoc.hasRolled,
      consecutiveSixes: onlineDoc.consecutiveSixes,
      winner: (onlineDoc.winner || null) as SeatColor | null,
      lastEvent: onlineDoc.lastEvent || base.lastEvent,
      tokens: remoteTokens,
      scores: { ...base.scores, ...onlineDoc.scores },
      captures: { ...base.captures, ...onlineDoc.captures },
      legalTokenIds: legal,
    };
  });
  const [isRolling, setIsRolling] = useState(false);
  const [hoppingTokenId, setHoppingTokenId] = useState<string | null>(null);
  const [trailKey, setTrailKey] = useState<string | null>(null);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>(room.voiceMode);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isPttHolding, setIsPttHolding] = useState(false);
  const [showVoiceSheet, setShowVoiceSheet] = useState(false);
  const [showInviteSheet, setShowInviteSheet] = useState(false);
  const [showChatSheet, setShowChatSheet] = useState(false);
  const [turnTimer, setTurnTimer] = useState(room.turnSeconds);

  const toggleChat = useCallback(
    (next: boolean) => {
      setShowChatSheet(next);
      onChatOpenChange?.(next);
    },
    [onChatOpenChange]
  );
  const [toastText, setToastText] = useState(
    isOnline
      ? `Online ${room.playerCount}P match live!`
      : room.playerCount === 5
      ? '5-Player Pentagon live! Roll dice.'
      : initialPreset === 'midmatch'
      ? `Maya: "Don't roll a 6!"`
      : room.mode === 'quick'
      ? 'Quick Rush: first 2 coins home wins!'
      : 'Your turn — roll the dice!'
  );
  const [activeBubble, setActiveBubble] = useState<{ seat: SeatColor; text: string } | null>(null);
  const [popupMessage, setPopupMessage] = useState<RoomChatMessage | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [speakingSeat, setSpeakingSeat] = useState<SeatColor | null>(null);
  const [grassFailed, setGrassFailed] = useState(false);

  const timersRef = useRef<number[]>([]);
  const gameRef = useRef(game);
  gameRef.current = game;
  const seenMoveIdRef = useRef<number>(onlineDoc?.lastMoveId ?? 0);
  const isAnimatingLocalRef = useRef(false);
  const isAnimatingRemoteRef = useRef(false);
  const outcomeRecordedRef = useRef(false);
  const timeoutSentKeyRef = useRef('');
  const lastSeenChatIdRef = useRef<string | null>(
    chatMessages.length > 0 ? chatMessages[chatMessages.length - 1].id : null
  );

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearScheduled = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearScheduled();
  }, [clearScheduled]);

  useEffect(() => {
    sound.enabled = speakerOn;
    sound.setVolume(voiceSettings.outputVolume);
  }, [speakerOn, voiceSettings.outputVolume]);

  const activeSeats = useMemo(
    () => room.seats.slice(0, room.playerCount),
    [room.seats, room.playerCount]
  );

  const seatLookup = useMemo(() => {
    const map = {} as Record<SeatColor, RoomConfig['seats'][number]>;
    for (const s of room.seats) {
      map[s.seat] = s;
    }
    return map;
  }, [room.seats]);

  const showBubble = useCallback(
    (seat: SeatColor, text: string, duration = 2200) => {
      setActiveBubble({ seat, text });
      setSpeakingSeat(seat);
      schedule(() => {
        setActiveBubble((prev) => (prev?.seat === seat && prev.text === text ? null : prev));
        setSpeakingSeat((prev) => (prev === seat ? null : prev));
      }, duration);
    },
    [schedule]
  );

  // Surface new room chat messages as live speech bubbles & toast on every member's board
  useEffect(() => {
    if (chatMessages.length === 0) return;
    const latest = chatMessages[chatMessages.length - 1];
    if (lastSeenChatIdRef.current === null) {
      lastSeenChatIdRef.current = latest.id;
      return;
    }
    if (latest.id !== lastSeenChatIdRef.current) {
      lastSeenChatIdRef.current = latest.id;
      const isMine = myUid ? latest.senderUid === myUid : latest.senderSeat === mySeat;
      showBubble(latest.senderSeat, latest.text, 4500);
      setToastText(isMine ? `You: ${latest.text}` : `${latest.senderHandle}: ${latest.text}`);
      if (!showChatSheet) {
        setPopupMessage(latest);
        schedule(() => {
          setPopupMessage((prev) => (prev?.id === latest.id ? null : prev));
        }, 4800);
      }
      if (!isMine) sound.click();
    }
  }, [chatMessages, mySeat, myUid, showBubble, showChatSheet, schedule]);

  const handleToggleSeatMute = (seatColor: SeatColor) => {
    const target = room.seats.find((s) => s.seat === seatColor);
    const nextMuted = target ? !target.isMuted : false;
    onTogglePeerMute?.(seatColor, nextMuted);
    onUpdateRoom((prev) => ({
      ...prev,
      seats: prev.seats.map((s) =>
        s.seat === seatColor ? { ...s, isMuted: nextMuted } : s
      ),
    }));
  };

  // Sync incoming Firestore online room updates & animate remote coin moves box-by-box
  useEffect(() => {
    if (!onlineDoc) return;

    const applyRemoteSnapshot = (docState: OnlineRoomDoc) => {
      const prev = gameRef.current;
      const remoteTokens = tokensRecordFromSteps(docState.tokens);
      const activeOrder = getActiveOnlineTurnOrder(docState);
      const legal =
        docState.phase === 'MOVE' && docState.currentTurn === mySeat
          ? getLegalTokenIds(remoteTokens, docState.currentTurn, docState.diceValue, prev.finalStep)
          : [];
      setGame({
        ...prev,
        turnOrder: activeOrder.length > 0 ? activeOrder : prev.turnOrder,
        currentTurn: docState.currentTurn,
        diceValue: docState.diceValue,
        phase: docState.phase,
        hasRolled: docState.hasRolled,
        consecutiveSixes: docState.consecutiveSixes,
        winner: (docState.winner || null) as SeatColor | null,
        lastEvent: docState.lastEvent || prev.lastEvent,
        tokens: remoteTokens,
        scores: { ...prev.scores, ...docState.scores },
        captures: { ...prev.captures, ...docState.captures },
        legalTokenIds: legal,
      });
      if (docState.lastEvent) setToastText(docState.lastEvent);
      if (docState.turnDeadline && docState.turnDeadline > 0) {
        setTurnTimer(Math.max(0, Math.ceil((docState.turnDeadline - Date.now()) / 1000)));
      } else {
        setTurnTimer(room.turnSeconds);
      }
      timeoutSentKeyRef.current = '';
    };

    if (isAnimatingLocalRef.current || isAnimatingRemoteRef.current) return;

    // Play remote box-by-box coin hopping when a new move arrives
    if (
      onlineDoc.lastMoveId > seenMoveIdRef.current &&
      onlineDoc.lastMovedSeat &&
      onlineDoc.lastMovedTokenId &&
      onlineDoc.lastMovedSteps > 0
    ) {
      seenMoveIdRef.current = onlineDoc.lastMoveId;
      const moveSeat = onlineDoc.lastMovedSeat as SeatColor;
      const tokenId = onlineDoc.lastMovedTokenId;
      const prevState = gameRef.current;
      const prevTok = prevState.tokens[moveSeat]?.find((t) => t.id === tokenId);
      const remoteTokens = tokensRecordFromSteps(onlineDoc.tokens);
      const destTok = remoteTokens[moveSeat]?.find((t) => t.id === tokenId);

      if (prevTok && destTok && prevTok.step !== destTok.step) {
        isAnimatingRemoteRef.current = true;
        const startStep = prevTok.step;
        const exitedYard = startStep === -1;
        const targetSteps: number[] = exitedYard
          ? [0]
          : Array.from({ length: onlineDoc.lastMovedSteps }, (_, i) =>
              Math.min(prevState.finalStep, startStep + i + 1)
            );
        const workingTokens = cloneTokens(prevState.tokens);
        setGame((p) => ({ ...p, phase: 'ANIMATING', legalTokenIds: [] }));
        setHoppingTokenId(tokenId);

        const getTrailKey = (step: number): string | null => {
          if (step < 0 || step >= prevState.finalStep) return null;
          if (prevState.playerCount === 5) {
            if (step < prevState.homeStretchStart) {
              const idx = getTokenTrackIndex(moveSeat, step, 5);
              return idx !== null ? `5p:${idx}` : null;
            }
            return `5p:${moveSeat}:${step}`;
          }
          const coord = getTokenCoord4P({ id: tokenId, seat: moveSeat, index: 0, step });
          return coord ? `${coord[0]},${coord[1]}` : null;
        };

        const runRemoteHop = (hopIndex: number) => {
          const nextStep = targetSteps[hopIndex];
          const prevStep = hopIndex === 0 ? startStep : targetSteps[hopIndex - 1];
          const tok = workingTokens[moveSeat].find((t) => t.id === tokenId);
          if (!tok) {
            isAnimatingRemoteRef.current = false;
            setHoppingTokenId(null);
            setTrailKey(null);
            applyRemoteSnapshot(onlineDoc);
            return;
          }
          tok.step = nextStep;
          setTrailKey(getTrailKey(prevStep));
          setHoppingTokenId(null);
          const snap = cloneTokens(workingTokens);
          setGame((p) => ({ ...p, tokens: snap }));
          window.requestAnimationFrame(() => setHoppingTokenId(tokenId));
          if (exitedYard) sound.exitYard();
          else sound.tokenStep(hopIndex);

          if (hopIndex + 1 < targetSteps.length) {
            schedule(() => runRemoteHop(hopIndex + 1), 195);
          } else {
            schedule(() => {
              isAnimatingRemoteRef.current = false;
              setHoppingTokenId(null);
              setTrailKey(null);
              if (onlineDoc.phase === 'GAME_OVER') sound.winFanfare();
              applyRemoteSnapshot(onlineDoc);
            }, 190);
          }
        };

        runRemoteHop(0);
        return;
      }
    }

    seenMoveIdRef.current = Math.max(seenMoveIdRef.current, onlineDoc.lastMoveId);
    applyRemoteSnapshot(onlineDoc);
  }, [onlineDoc, mySeat, room.turnSeconds, schedule]);

  // Record win / match stats once on game over in online mode
  useEffect(() => {
    if (!isOnline || game.phase !== 'GAME_OVER' || outcomeRecordedRef.current) return;
    outcomeRecordedRef.current = true;
    const didWin = game.winner === mySeat || !!game.winningTeam?.includes(mySeat);
    onRecordOutcome?.(didWin);
  }, [isOnline, game.phase, game.winner, game.winningTeam, mySeat, onRecordOutcome]);

  /**
   * Step-by-step box-by-box coin hopping!
   * Moves the selected coin 1 box every 195ms with ascending wooden tap sound
   * and a soft trail ring behind it before resolving captures/safe/win.
   */
  const executeMove = useCallback(
    (tokenId: string) => {
      const baseState = gameRef.current;
      if (baseState.phase !== 'MOVE' || !baseState.legalTokenIds.includes(tokenId)) return;

      const seat = baseState.currentTurn;
      const seatName = seatLookup[seat]?.name ?? seat;
      const targetToken = baseState.tokens[seat].find((t) => t.id === tokenId);
      if (!targetToken) return;

      const startStep = targetToken.step;
      const exitedYard = startStep === -1;
      const targetSteps: number[] = exitedYard
        ? [0]
        : Array.from({ length: baseState.diceValue }, (_, i) =>
            Math.min(baseState.finalStep, startStep + i + 1)
          );

      // Lock board while coin hops box-by-box
      isAnimatingLocalRef.current = true;
      setGame((prev) => ({
        ...prev,
        phase: 'ANIMATING',
        legalTokenIds: [],
      }));
      setHoppingTokenId(tokenId);

      const HOP_MS = 195;
      const workingTokens = cloneTokens(baseState.tokens);

      const getTrailKeyForStep = (step: number): string | null => {
        if (step < 0 || step >= baseState.finalStep) return null;
        if (baseState.playerCount === 5) {
          if (step < baseState.homeStretchStart) {
            const idx = getTokenTrackIndex(seat, step, 5);
            return idx !== null ? `5p:${idx}` : null;
          }
          return `5p:${seat}:${step}`;
        }
        const coord = getTokenCoord4P({ id: tokenId, seat, index: 0, step });
        return coord ? `${coord[0]},${coord[1]}` : null;
      };

      const runHop = (hopIndex: number) => {
        const nextStep = targetSteps[hopIndex];
        const prevStep = hopIndex === 0 ? startStep : targetSteps[hopIndex - 1];
        const tok = workingTokens[seat].find((t) => t.id === tokenId);
        if (!tok) {
          isAnimatingLocalRef.current = false;
          return;
        }

        tok.step = nextStep;
        setTrailKey(getTrailKeyForStep(prevStep));
        setHoppingTokenId(null);
        const snapshot = cloneTokens(workingTokens);
        setGame((prev) => ({ ...prev, tokens: snapshot }));
        window.requestAnimationFrame(() => setHoppingTokenId(tokenId));

        if (exitedYard) {
          sound.exitYard();
        } else {
          sound.tokenStep(hopIndex);
        }

        if (hopIndex + 1 < targetSteps.length) {
          schedule(() => runHop(hopIndex + 1), HOP_MS);
        } else {
          schedule(() => {
            isAnimatingLocalRef.current = false;
            setHoppingTokenId(null);
            setTrailKey(null);

            const outcome = finalizeTokenMove(baseState, snapshot, tokenId, exitedYard);
            if (outcome.didWin) {
              sound.winFanfare();
            } else if (outcome.capturedSeat) {
              sound.capture();
              setToastText(`${seatName}: "${randomLine('capture')}"`);
              showBubble(seat, 'Captured!', 2400);
            } else if (outcome.reachedHome) {
              sound.homeFinish();
              setToastText(`${seatName}: "${randomLine('home')}"`);
              showBubble(seat, 'Home!', 2200);
            } else if (outcome.exitedYard) {
              setToastText(`${seatName} entered the track!`);
            } else if (outcome.landedSafe) {
              sound.safeStar();
              setToastText(`${seatName} landed on a safe star!`);
            } else {
              setToastText(
                seat === mySeat
                  ? `You moved ${baseState.diceValue} boxes.`
                  : `${seatName} moved ${baseState.diceValue} boxes.`
              );
            }

            setGame(outcome.nextState);
            setTurnTimer(room.turnSeconds);

            if (isOnline && onPushOnlineMove) {
              const nextMoveId = Math.max(seenMoveIdRef.current, onlineDoc?.lastMoveId ?? 0) + 1;
              seenMoveIdRef.current = nextMoveId;
              onPushOnlineMove(outcome.nextState, {
                lastMoveId: nextMoveId,
                lastMovedSeat: seat,
                lastMovedTokenId: tokenId,
                lastMovedSteps: targetSteps.length,
              });
            }
          }, 190);
        }
      };

      runHop(0);
    },
    [isOnline, mySeat, onPushOnlineMove, onlineDoc?.lastMoveId, room.turnSeconds, schedule, seatLookup, showBubble]
  );

  // Roll the dice (shared by human and bot)
  const performRoll = useCallback(
    (forcedByTimer = false) => {
      const current = gameRef.current;
      if (current.phase !== 'ROLL' || isRolling) return;

      const seat = current.currentTurn;
      const seatName = seatLookup[seat]?.name ?? seat;
      const nextVal = rollDiceValue(current);

      setIsRolling(true);
      sound.diceRoll();

      schedule(() => {
        setIsRolling(false);
        const latest = gameRef.current;
        if (latest.phase !== 'ROLL' || latest.currentTurn !== seat) return;

        const legal = getLegalTokenIds(latest.tokens, seat, nextVal, latest.finalStep);

        if (nextVal === 6) {
          setToastText(
            seat === mySeat
              ? forcedByTimer
                ? 'Auto-rolled a 6! Pick a coin.'
                : 'You rolled a 6! Bonus turn!'
              : `${seatName}: "${randomLine('roll6')}"`
          );
          if (seat !== mySeat) {
            showBubble(seat, '6!', 1800);
          }
        } else {
          setToastText(
            seat === mySeat
              ? `You rolled a ${nextVal}!`
              : `${seatName} rolled a ${nextVal}.`
          );
        }

        if (legal.length === 0) {
          const waitingState: LudoGameState = {
            ...latest,
            diceValue: nextVal,
            hasRolled: true,
            phase: 'ANIMATING',
            legalTokenIds: [],
            rollsCount: latest.rollsCount + 1,
            lastEvent:
              seat === mySeat
                ? `Rolled ${nextVal} — no legal moves.`
                : `${seatName} rolled ${nextVal} — passing.`,
          };
          setGame(waitingState);
          setToastText(
            seat === mySeat
              ? `Rolled ${nextVal} — need a 6 to leave yard.`
              : `${seatName} rolled ${nextVal} — no moves.`
          );

          schedule(() => {
            const passedState: LudoGameState = {
              ...gameRef.current,
              diceValue: nextVal,
              currentTurn: getNextTurn(seat, gameRef.current.turnOrder),
              hasRolled: false,
              phase: 'ROLL',
              legalTokenIds: [],
              lastEvent: `${seatName} rolled ${nextVal} — passing.`,
            };
            setGame(passedState);
            setTurnTimer(room.turnSeconds);
            if (isOnline && onPushOnlineMove) {
              onPushOnlineMove(passedState);
            }
          }, 720);
          return;
        }

        const moveReadyState: LudoGameState = {
          ...latest,
          diceValue: nextVal,
          hasRolled: true,
          phase: 'MOVE',
          legalTokenIds: legal,
          rollsCount: latest.rollsCount + 1,
          lastEvent: `${seatName} rolled ${nextVal}!`,
        };
        setGame(moveReadyState);
        if (isOnline && onPushOnlineMove) {
          onPushOnlineMove(moveReadyState);
        }
      }, 360);
    },
    [isOnline, isRolling, mySeat, onPushOnlineMove, room.turnSeconds, schedule, seatLookup, showBubble]
  );

  // Automatic bot turn handling (OFFLINE only — online mode NEVER uses bots for absent players!)
  useEffect(() => {
    if (isOnline) return;
    if (game.phase === 'GAME_OVER' || game.phase === 'ANIMATING' || isRolling) return;
    if (game.currentTurn === mySeat) return;

    const diffMeta = DIFFICULTY_META[room.difficulty];

    if (game.phase === 'ROLL') {
      const id = schedule(() => performRoll(false), diffMeta.botRollMs);
      return () => window.clearTimeout(id);
    }

    if (game.phase === 'MOVE') {
      const choice = chooseBestBotMove(game, room.difficulty);
      if (choice) {
        const id = schedule(() => executeMove(choice), diffMeta.botMoveMs);
        return () => window.clearTimeout(id);
      }
    }
  }, [game, isOnline, isRolling, mySeat, room.difficulty, performRoll, executeMove, schedule]);

  // Turn countdown timer & 5-life offline auto-pass (15s / 20s)
  useEffect(() => {
    if (game.phase === 'GAME_OVER' || game.phase === 'ANIMATING') return;
    const interval = window.setInterval(() => {
      if (isOnline && onlineDoc && onlineDoc.turnDeadline && onlineDoc.turnDeadline > 0) {
        const remainingMs = onlineDoc.turnDeadline - Date.now();
        const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
        setTurnTimer(remainingSec);

        // Give a 1.2s grace buffer so a real player's tap right at 0s still wins
        if (remainingMs <= -1200 && onPassOfflineTurn) {
          const curSeat = onlineDoc.currentTurn;
          const activeOrder = getActiveOnlineTurnOrder(onlineDoc);
          const timeoutKey = `${onlineDoc.turnDeadline}-${curSeat}`;
          if (timeoutSentKeyRef.current === timeoutKey) return;

          // Referee election: if it's my turn I pass myself; otherwise first active non-timed-out player passes
          const refereeSeat =
            curSeat === mySeat
              ? mySeat
              : activeOrder.find((s) => s !== curSeat) ?? curSeat;
          if (mySeat !== refereeSeat) return;

          timeoutSentKeyRef.current = timeoutKey;
          const currentLives = onlineDoc.lives?.[curSeat] ?? MAX_OFFLINE_LIVES;
          const nextLivesVal = Math.max(0, currentLives - 1);
          const nextLives: Record<string, number> = {
            ...(onlineDoc.lives ?? {}),
            [curSeat]: nextLivesVal,
          };
          const nextAbsent: Record<string, boolean> = {
            ...(onlineDoc.absentSeats ?? {}),
          };
          if (nextLivesVal <= 0) {
            nextAbsent[curSeat] = true;
          }

          const remainingActive = activeOrder.filter((s) => !nextAbsent[s]);
          const winnerSeat = remainingActive.length === 1 ? remainingActive[0] : null;
          const nextTurn = getNextTurn(curSeat, activeOrder.length > 0 ? activeOrder : gameRef.current.turnOrder);
          const resolvedNextTurn = nextAbsent[nextTurn]
            ? remainingActive[0] ?? nextTurn
            : nextTurn;
          const timedOutName = onlineDoc.seats[curSeat]?.handle || seatLookup[curSeat]?.name || curSeat;

          onPassOfflineTurn({
            timedOutSeat: curSeat,
            timedOutName,
            nextLives,
            nextAbsent,
            nextTurn: resolvedNextTurn,
            winnerSeat,
          });
        }
        return;
      }

      setTurnTimer((prev) => {
        if (prev <= 1) {
          const cur = gameRef.current;
          if (cur.currentTurn === mySeat && cur.phase === 'ROLL') {
            performRoll(true);
          } else if (cur.currentTurn === mySeat && cur.phase === 'MOVE') {
            const firstLegal = cur.legalTokenIds[0];
            if (firstLegal) executeMove(firstLegal);
          }
          return room.turnSeconds;
        }
        return prev - 1;
      });
    }, 500);
    return () => window.clearInterval(interval);
  }, [game.phase, game.currentTurn, isOnline, onlineDoc, mySeat, onPassOfflineTurn, performRoll, executeMove, room.turnSeconds, seatLookup]);

  // Keyboard shortcuts: R or Space to roll
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space' || e.key.toLowerCase() === 'r') {
        if (gameRef.current.currentTurn === mySeat && gameRef.current.phase === 'ROLL') {
          e.preventDefault();
          performRoll(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mySeat, performRoll]);

  // 4P coordinate -> tokens lookup
  const trackTokensMap4P = useMemo(() => {
    const map = new Map<string, TokenState[]>();
    if (game.playerCount !== 4) return map;
    for (const seat of game.turnOrder) {
      for (const token of game.tokens[seat]) {
        const coord = getTokenCoord4P(token);
        if (!coord) continue;
        const key = `${coord[0]},${coord[1]}`;
        const list = map.get(key) ?? [];
        list.push(token);
        map.set(key, list);
      }
    }
    return map;
  }, [game.tokens, game.playerCount, game.turnOrder]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
    } catch {
      // ignore sandbox block
    }
    setCodeCopied(true);
    schedule(() => setCodeCopied(false), 1500);
  };

  const handleReaction = (reaction: string) => {
    sound.click(true);
    setToastText(`You: "${reaction}"`);
    showBubble(mySeat, reaction, 2400);
    if (isOnline && onSendChatMessage) {
      Promise.resolve(onSendChatMessage(reaction)).catch(() => {});
    }
  };

  const handleRestart = () => {
    if (isOnline && onPlayAgainNewRoom) {
      onPlayAgainNewRoom();
      return;
    }
    clearScheduled();
    setIsRolling(false);
    setHoppingTokenId(null);
    setTrailKey(null);
    outcomeRecordedRef.current = false;
    setGame(createInitialGameState(room.mode, 'fresh', room.playerCount));
    setTurnTimer(room.turnSeconds);
    setToastText(`Fresh ${room.playerCount}P board dealt! Your turn.`);
    showBubble(mySeat, 'GLHF!', 1800);
  };

  const handleMicToggle = async () => {
    voiceRoomManager.unlockAudio();
    if (micStatus !== 'live' && onEnsureMicLive) {
      const nextStatus = await onEnsureMicLive();
      if (nextStatus !== 'live') {
        setToastText(
          voiceEngine.getLastError() || 'Mic could not start — allow microphone in settings.'
        );
        return;
      }
      setVoiceMode('open');
      setIsMicMuted(false);
      voiceEngine.setMuted(false);
      sound.micToggle(true);
      setToastText(
        voiceSnap && voiceSnap.connectedPeerUids.length > 0
          ? `Live mic ON · ${voiceSnap.connectedPeerUids.length} friend connected`
          : 'Live mic ON — waiting for friend voice'
      );
      return;
    }

    if (voiceMode === 'open') {
      setVoiceMode('ptt');
      setIsMicMuted(true);
      voiceEngine.setMuted(true);
      sound.micToggle(false);
      setToastText('Mic muted — Hold to Talk');
    } else {
      setVoiceMode('open');
      setIsMicMuted(false);
      voiceEngine.setMuted(false);
      sound.micToggle(true);
      setToastText('Live mic ON — talking to table');
    }
  };

  const isMyTurn = game.currentTurn === mySeat;
  const formattedTimer = `${String(Math.floor(turnTimer / 60)).padStart(2, '0')}:${String(
    turnTimer % 60
  ).padStart(2, '0')}`;

  const trackCells4P = useMemo(() => {
    const cells: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const inCorner =
          (r < 6 && c < 6) || (r < 6 && c > 8) || (r > 8 && c < 6) || (r > 8 && c > 8);
        const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
        if (inCorner || inCenter) continue;
        cells.push({ r, c });
      }
    }
    return cells;
  }, []);

  const renderYard4P = (seat: SeatColor, rowStart: number, colStart: number) => {
    const meta = SEAT_META[seat];
    const info = seatLookup[seat];
    const isAbsentOnline = isOnline && (info.isEmpty || !!onlineDoc?.absentSeats?.[seat]);
    const yardTokens = isAbsentOnline ? [] : game.tokens[seat].filter((t) => t.step === -1);
    const homeCount = countFinished(game.tokens, seat, 56);
    const isActiveTurn = !isAbsentOnline && game.currentTurn === seat && game.phase !== 'GAME_OVER';

    return (
      <div
        key={`yard-${seat}`}
        style={{
          gridRow: `${rowStart} / span 6`,
          gridColumn: `${colStart} / span 6`,
        }}
        className={`${meta.bgClass} p-2 sm:p-2.5 flex items-center justify-center border border-light-on-surface relative ${
          isActiveTurn ? 'ring-2 ring-inset ring-white/80' : ''
        } ${isAbsentOnline ? 'opacity-45 grayscale-[45%]' : ''}`}
      >
        {isAbsentOnline && (
          <span className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
            <span className="px-2 py-0.5 rounded-full bg-dark-surface/85 text-white font-label text-[10px] uppercase tracking-wider">
              {info.isEmpty ? 'Empty' : 'Out (0/5)'}
            </span>
          </span>
        )}
        {!isAbsentOnline && homeCount > 0 && (
          <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-full bg-dark-surface/75 text-white font-mono text-[10px] font-bold leading-none tabular-nums">
            {homeCount}/{game.targetHomeToWin}
          </span>
        )}
        <div className="w-full h-full rounded-lg bg-seat-amber-tint border-2 border-light-on-surface grid grid-cols-2 gap-1.5 p-1.5 sm:p-2 place-items-center">
          {[0, 1, 2, 3].map((slotIdx) => {
            const token = yardTokens[slotIdx];
            const isSelectable =
              !!token &&
              isMyTurn &&
              game.phase === 'MOVE' &&
              game.legalTokenIds.includes(token.id);

            return (
              <div
                key={slotIdx}
                className="w-full h-full rounded-full bg-white/40 border border-light-on-surface/15 flex items-center justify-center"
              >
                {token &&
                  (isSelectable ? (
                    <button
                      type="button"
                      onClick={() => executeMove(token.id)}
                      aria-label={`Move ${meta.label} coin out of yard`}
                      className="w-full h-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                    >
                      <TokenSvg fillHex={meta.tokenFill} isSelectable />
                    </button>
                  ) : (
                    <TokenSvg fillHex={meta.tokenFill} />
                  ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderSeatBadge = (
    seat: SeatColor,
    align: 'left' | 'right' | 'center',
    compact = false
  ) => {
    const info = seatLookup[seat];
    const meta = SEAT_META[seat];
    const isEmptyOnline = isOnline && info.isEmpty;
    const isAbsentOnline = isOnline && !!onlineDoc?.absentSeats?.[seat];
    const livesLeft = isOnline ? (onlineDoc?.lives?.[seat] ?? MAX_OFFLINE_LIVES) : MAX_OFFLINE_LIVES;
    const remoteUid = onlineDoc?.seats?.[seat]?.uid;
    const isPeerLive = isOnline && !!remoteUid && (seat === mySeat ? micStatus === 'live' : !!voiceSnap?.connectedPeerUids.includes(remoteUid));
    const isTurn = !isEmptyOnline && !isAbsentOnline && game.currentTurn === seat && game.phase !== 'GAME_OVER';
    const isSpeaking =
      seat === mySeat
        ? (voiceMode === 'open' && !isMicMuted && micLevel > 0.12) || isPttHolding
        : isOnline
        ? !!remoteUid && !!voiceSnap?.speakingPeerUids.includes(remoteUid) && !info.isMuted
        : !info.isMuted && (speakingSeat === seat || isTurn);
    const bubble = activeBubble?.seat === seat ? activeBubble.text : null;

    if (isEmptyOnline) {
      return (
        <div className="flex items-center gap-1.5 opacity-60 px-2 py-1 rounded-full bg-dark-surface-container-high/60 border border-dashed border-dark-outline">
          <span className={`w-2.5 h-2.5 rounded-full ${meta.bgClass}`} />
          <span className="font-label text-[11px] text-dark-on-surface-variant whitespace-nowrap">
            {meta.label} · Empty
          </span>
        </div>
      );
    }

    if (compact) {
      return (
        <div className={`flex flex-col items-center gap-0.5 text-center min-w-0 ${isAbsentOnline ? 'opacity-50' : ''}`}>
          <div
            className={`relative p-0.5 rounded-full border-2 shadow-[0_2px_0_0_rgba(0,0,0,0.4)] transition-transform ${
              isTurn
                ? 'bg-voice-live border-light-surface-container-lowest scale-105'
                : isSpeaking
                ? 'bg-voice-live border-[#86EFAC]'
                : 'bg-light-secondary border-light-secondary-container'
            }`}
          >
            <Avatar
              src={info.avatarUrl}
              alt={info.name}
              seat={seat}
              sizeClass="w-10 h-10"
              ringWidth="border-2"
            />
            {bubble ? (
              <span className="absolute -top-2 -right-3 px-1.5 py-0.5 rounded-full bg-white text-light-on-surface border border-light-on-surface text-[10px] font-bold leading-none whitespace-nowrap z-10 animate-toast-pop">
                {bubble}
              </span>
            ) : (
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border border-dark-surface flex items-center justify-center ${
                  isSpeaking || isPeerLive
                    ? 'bg-voice-live text-white'
                    : 'bg-dark-surface-container-highest text-dark-on-surface-variant'
                }`}
              >
                {isSpeaking || isPeerLive ? (
                  <AudioLines className="w-2.5 h-2.5" aria-hidden="true" />
                ) : (
                  <MicOff className="w-2.5 h-2.5" aria-hidden="true" />
                )}
              </span>
            )}
          </div>
          <span
            className={`font-label text-[11px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap leading-none ${
              isTurn ? `${meta.bgClass} text-white` : 'bg-dark-surface-container-high/90 text-dark-on-surface'
            }`}
          >
            {seat === mySeat && isTurn ? 'You' : info.name}
          </span>
          <span className="font-mono text-[10px] text-dark-secondary tabular-nums leading-none flex items-center gap-0.5">
            {isAbsentOnline ? (
              'OUT'
            ) : isTurn ? (
              formattedTimer
            ) : isOnline ? (
              <>
                <Heart className="w-2.5 h-2.5 fill-current text-red-400" />
                {livesLeft}/{MAX_OFFLINE_LIVES}
              </>
            ) : (
              game.scores[seat].toLocaleString()
            )}
          </span>
        </div>
      );
    }

    return (
      <div
        className={`flex items-center gap-gutter-sm ${
          align === 'right' ? 'flex-row-reverse text-right' : 'flex-row text-left'
        }`}
      >
        <div
          className={`relative p-1 rounded-full border-2 shadow-[0_3px_0_0_rgba(0,0,0,0.42)] shrink-0 transition-transform ${
            isTurn
              ? 'bg-voice-live border-light-surface-container-lowest scale-105'
              : isSpeaking
              ? 'bg-voice-live border-[#86EFAC]'
              : 'bg-light-secondary border-light-secondary-container'
          }`}
        >
          <Avatar
            src={info.avatarUrl}
            alt={info.name}
            seat={seat}
            sizeClass="w-11 h-11 sm:w-12 sm:h-12"
            ringWidth="border-2"
          />

          {bubble ? (
            <span
              className={`absolute -top-2.5 ${
                align === 'right' ? '-left-3' : '-right-3'
              } px-1.5 py-0.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-on-surface font-label text-[11px] font-bold leading-none shadow-sm whitespace-nowrap animate-toast-pop z-10`}
            >
              {bubble}
            </span>
          ) : (
            <span
              aria-label={isSpeaking ? 'Speaking' : isPeerLive ? 'Voice live' : 'Muted'}
              className={`absolute -bottom-1 ${
                align === 'right' ? '-left-1' : '-right-1'
              } w-5 h-5 rounded-full border-2 border-dark-surface flex items-center justify-center ${
                isSpeaking || isPeerLive
                  ? 'bg-voice-live text-light-on-primary'
                  : 'bg-dark-surface-container-highest text-dark-on-surface-variant'
              }`}
            >
              {isSpeaking || isPeerLive ? (
                <AudioLines className="w-3 h-3" aria-hidden="true" />
              ) : (
                <MicOff className="w-3 h-3" aria-hidden="true" />
              )}
            </span>
          )}
        </div>

        <div className={`flex flex-col ${align === 'right' ? 'items-end' : 'items-start'} ${isAbsentOnline ? 'opacity-55' : ''}`}>
          <span
            className={`font-label text-label-sm px-gutter-sm py-0.5 rounded-full whitespace-nowrap ${
              seat === mySeat && isTurn
                ? 'bg-light-primary text-dark-on-surface'
                : isTurn
                ? `${meta.bgClass} text-white`
                : 'bg-dark-surface-container-high/90 text-dark-on-surface'
            }`}
          >
            {seat === mySeat ? (isTurn ? 'You · Turn' : info.handle) : info.handle}
          </span>
          <span
            className={`font-mono text-mono-sm px-gutter-sm tabular-nums flex items-center gap-1 ${
              seat === mySeat && isTurn ? 'text-dark-on-surface' : 'text-dark-secondary'
            }`}
          >
            {isAbsentOnline ? (
              <span className="text-red-300">Out (0/5)</span>
            ) : (
              <>
                {isTurn && <span>{formattedTimer}</span>}
                {isOnline && (
                  <span
                    className={`inline-flex items-center gap-0.5 ${
                      livesLeft <= 1 ? 'text-red-300' : livesLeft <= 2 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                    title={`${livesLeft} offline lives remaining`}
                  >
                    <Heart className="w-3 h-3 fill-current" aria-hidden="true" />
                    {livesLeft}
                  </span>
                )}
                {!isTurn && !isOnline && <span>{game.scores[seat].toLocaleString()}</span>}
              </>
            )}
          </span>
        </div>
      </div>
    );
  };

  const standings = useMemo(() => {
    return [...game.turnOrder]
      .map((seat) => ({
        seat,
        info: seatLookup[seat],
        home: countFinished(game.tokens, seat, game.finalStep),
        captures: game.captures[seat],
        score: game.scores[seat],
      }))
      .sort((a, b) => b.home - a.home || b.score - a.score);
  }, [game.turnOrder, game.tokens, game.finalStep, game.captures, game.scores, seatLookup]);

  const rollLabel = isRolling
    ? 'Rolling...'
    : game.phase === 'ANIMATING'
    ? 'Moving...'
    : game.phase === 'MOVE' && isMyTurn
    ? 'Tap a Coin'
    : !isMyTurn
    ? `${seatLookup[game.currentTurn].name}'s turn`
    : 'Roll Dice';

  return (
    <div className="relative min-h-[100dvh] w-full bg-[#18391e] text-dark-on-surface font-body flex flex-col justify-between overflow-x-clip">
      {/* Lush Meadow Tabletop Background */}
      {!grassFailed && (
        <img
          src={ASSETS.grassTableBg}
          alt=""
          aria-hidden="true"
          onError={() => setGrassFailed(true)}
          className="fixed inset-0 w-full h-full object-cover pointer-events-none select-none"
        />
      )}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-gradient-to-b from-dark-surface/55 via-dark-surface/30 to-dark-surface/65 pointer-events-none"
      />

      {/* Inner Centered Play Stage */}
      <div className="relative z-10 w-full max-w-[430px] sm:max-w-[560px] mx-auto min-h-[100dvh] flex flex-col justify-between px-3 sm:px-page-margin safe-pt safe-pb gap-2">
        {/* Top Match Header */}
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onLeave}
            aria-label="Leave table"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container-high text-dark-on-surface border-2 border-light-secondary-container shadow-[0_2px_0_0_rgba(0,0,0,0.4)] hover:bg-dark-surface-container-highest active:translate-y-[1px] transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowInviteSheet(true);
              handleCopyCode().catch(() => {});
            }}
            title="Share or invite friends on WhatsApp"
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border-2 border-light-secondary-container shadow-[0_2px_0_0_rgba(0,0,0,0.35)] hover:bg-dark-surface-container-highest cursor-pointer min-w-0"
          >
            <span className="font-display text-title-md text-dark-on-surface whitespace-nowrap">
              LudoVox {room.playerCount}P
            </span>
            <span className="font-mono text-mono-sm text-dark-secondary tabular-nums flex items-center gap-1 whitespace-nowrap">
              {codeCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-voice-live" />
                  Share
                </>
              ) : (
                room.code
              )}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleChat(true)}
              aria-label="Open room chat"
              title="Message everyone in room"
              className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-primary text-white border-2 border-light-surface-container-lowest shadow-[0_2px_0_0_rgba(0,0,0,0.4)] hover:brightness-110 active:translate-y-[1px] transition cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-seat-red text-white font-mono text-[10px] font-bold flex items-center justify-center leading-none border border-white">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowVoiceSheet(true)}
              aria-label="Voice clarity settings"
              title="Voice clarity settings"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-voice-live text-white border-2 border-light-surface-container-lowest shadow-[0_2px_0_0_rgba(0,0,0,0.4)] hover:brightness-110 active:translate-y-[1px] transition cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>
            {!isOnline && (
              <button
                type="button"
                onClick={handleRestart}
                aria-label="Restart match"
                title="Restart match"
                className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container-high text-dark-on-surface border-2 border-light-secondary-container shadow-[0_2px_0_0_rgba(0,0,0,0.4)] hover:bg-dark-surface-container-highest active:translate-y-[1px] transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSpeakerOn((prev) => !prev)}
              aria-label={speakerOn ? 'Mute table audio' : 'Unmute table audio'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container-high text-dark-on-surface border-2 border-light-secondary-container shadow-[0_2px_0_0_rgba(0,0,0,0.4)] hover:bg-dark-surface-container-highest active:translate-y-[1px] transition cursor-pointer"
            >
              {speakerOn ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-dark-error" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Compact Difficulty + 30s-2m Dice Time Selector + Team Voice Controls */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {!isOnline || isHost ? (
              <>
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-dark-surface-container-high/90 border border-light-secondary-container/80 shadow-[0_2px_0_0_rgba(0,0,0,0.3)]"
                  role="group"
                  aria-label="Match difficulty"
                >
                  {DIFFICULTY_ORDER.map((level) => {
                    const meta = DIFFICULTY_META[level];
                    const active = room.difficulty === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (room.difficulty === level) return;
                          sound.click(true);
                          onChangeDifficulty?.(level);
                          setTurnTimer(meta.turnSeconds);
                          setToastText(`Turn clock: ${formatTurnSeconds(meta.turnSeconds)} (${meta.label})`);
                        }}
                        className={`min-h-[26px] px-2.5 rounded-full font-label text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? meta.activeClass
                            : 'text-dark-on-surface/80 hover:text-dark-on-surface'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-dark-surface-container-high/90 border border-light-secondary-container/80 shadow-[0_2px_0_0_rgba(0,0,0,0.3)]"
                  role="group"
                  aria-label="Dice turn time"
                >
                  {TURN_TIME_OPTIONS.map((sec) => {
                    const active = room.turnSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (room.turnSeconds === sec) return;
                          sound.click(true);
                          onChangeTurnSeconds?.(sec);
                          setTurnTimer(sec);
                          setToastText(`Dice time: ${formatTurnSeconds(sec)}`);
                        }}
                        className={`min-h-[26px] px-2 rounded-full font-mono text-[10px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-light-primary text-white'
                            : 'text-dark-on-surface/80 hover:text-dark-on-surface'
                        }`}
                      >
                        {formatTurnSeconds(sec)}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <span
                className={`px-3 py-1 rounded-full border font-label text-[11px] ${DIFFICULTY_META[room.difficulty].badgeClass}`}
              >
                {DIFFICULTY_META[room.difficulty].label} · {formatTurnSeconds(room.turnSeconds)} turns
              </span>
            )}
            {isOnline && voiceSnap?.audioBlocked && (
              <button
                type="button"
                onClick={() => voiceRoomManager.unlockAudio()}
                className="px-3 py-1 rounded-full bg-voice-live text-white border border-white font-label text-[11px] cursor-pointer animate-pulse"
              >
                Tap to Hear Room
              </button>
            )}
            {isOnline && micStatus !== 'live' && (
              <button
                type="button"
                onClick={() => {
                  handleMicToggle().catch(() => {});
                }}
                className="px-3 py-1 rounded-full bg-seat-red text-white border border-white font-label text-[11px] cursor-pointer flex items-center gap-1"
              >
                <MicOff className="w-3 h-3" aria-hidden="true" />
                <span>{micStatus === 'denied' || micStatus === 'fallback' ? 'Retry Mic' : 'Enable Mic'}</span>
              </button>
            )}
          </div>

          {/* One-Tap Team Voice Strip (online mode) */}
          {isOnline && (
            <div className="w-full flex items-center justify-center gap-1.5 flex-wrap">
              {activeSeats
                .filter((s) => !s.isEmpty && !onlineDoc?.absentSeats?.[s.seat])
                .map((s) => {
                  const uid = onlineDoc?.seats?.[s.seat]?.uid;
                  const isMe = s.seat === mySeat;
                  const connected = isMe
                    ? micStatus === 'live'
                    : !!uid && !!voiceSnap?.connectedPeerUids.includes(uid);
                  const speaking = isMe
                    ? micStatus === 'live' && !isMicMuted && micLevel > 0.1
                    : !!uid && !!voiceSnap?.speakingPeerUids.includes(uid) && !s.isMuted;
                  const muted = isMe ? isMicMuted || micStatus !== 'live' : s.isMuted;
                  return (
                    <button
                      key={s.seat}
                      type="button"
                      onClick={() => {
                        if (isMe) handleMicToggle().catch(() => {});
                        else handleToggleSeatMute(s.seat);
                      }}
                      title={muted ? `Unmute ${s.name}` : `Mute ${s.name}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-label transition cursor-pointer ${
                        speaking
                          ? 'bg-voice-live text-white border-white scale-105'
                          : muted
                          ? 'bg-dark-surface-container-high/85 text-dark-on-surface-variant border-dark-outline'
                          : connected
                          ? 'bg-dark-surface-container-high/95 text-white border-voice-live'
                          : 'bg-dark-surface-container-high/85 text-amber-200 border-amber-400/70'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          speaking
                            ? 'bg-white animate-pulse'
                            : muted
                            ? 'bg-red-400'
                            : connected
                            ? 'bg-voice-live'
                            : 'bg-amber-400 animate-pulse'
                        }`}
                      />
                      <span className="max-w-[68px] truncate">{isMe ? 'You' : s.name}</span>
                      {muted ? (
                        <MicOff className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Mic className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              {voiceSnap &&
                voiceSnap.totalRemotePeers > 0 &&
                voiceSnap.connectedPeerUids.length < voiceSnap.totalRemotePeers && (
                  <button
                    type="button"
                    onClick={() => voiceRoomManager.reconnectAll()}
                    className="px-2 py-0.5 rounded-full bg-seat-amber text-dark-surface border border-white font-label text-[10px] cursor-pointer"
                  >
                    Reconnect
                  </button>
                )}
            </div>
          )}
        </div>
        {isOnline && (micError || voiceSnap?.error) && (
          <p className="text-center font-label text-[11px] text-white bg-seat-red/90 px-3 py-1 rounded-full mx-auto max-w-full truncate">
            {micError || voiceSnap?.error}
          </p>
        )}

        {/* Pop-up On-Screen Chat Message Notification */}
        {popupMessage && !showChatSheet && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-[calc(env(safe-area-inset-top)+3.75rem)] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[400px] animate-toast-pop"
          >
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-light-surface-container-lowest/98 text-light-on-surface border-2 border-light-primary shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
              <button
                type="button"
                onClick={() => {
                  setPopupMessage(null);
                  toggleChat(true);
                }}
                className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
              >
                <span
                  className={`w-8 h-8 rounded-full ${SEAT_META[popupMessage.senderSeat].bgClass} text-white font-display text-[13px] flex items-center justify-center shrink-0 border border-white shadow-sm`}
                >
                  {(popupMessage.senderName || 'P').slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-label text-[11px] text-light-primary truncate">
                      {popupMessage.senderUid === myUid ? 'You' : popupMessage.senderHandle}
                    </span>
                    <span className="font-label text-[10px] text-light-on-surface-variant">
                      · Tap to reply
                    </span>
                  </div>
                  <p className="font-body text-[14px] font-semibold text-light-on-surface leading-snug break-words line-clamp-2">
                    {popupMessage.text}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPopupMessage(null)}
                aria-label="Dismiss message popup"
                className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Board Area */}
        <main className="flex-1 flex flex-col justify-center gap-2 sm:gap-3">
          {/* Top Player Seats */}
          {game.playerCount === 5 ? (
            <div className="grid grid-cols-3 items-end gap-1 px-1">
              {renderSeatBadge('red', 'left', true)}
              {renderSeatBadge('green', 'center', true)}
              {renderSeatBadge('amber', 'right', true)}
            </div>
          ) : (
            <div className="flex items-end justify-between gap-gutter-sm">
              {renderSeatBadge('red', 'left')}
              {renderSeatBadge('green', 'right')}
            </div>
          )}

          {/* Wooden Framed Ludo Board (4P 15x15 or 5P Pentagon) */}
          <section
            aria-label={`${game.playerCount}-player Ludo game board`}
            className="p-1.5 sm:p-gutter-sm rounded-xl bg-light-secondary border-2 border-light-secondary-container shadow-[0_6px_0_0_rgba(0,0,0,0.48)]"
          >
            {game.playerCount === 5 ? (
              <PentagonBoard5P
                game={game}
                isMyTurn={isMyTurn}
                hoppingTokenId={hoppingTokenId}
                trailKey={trailKey}
                onSelectToken={executeMove}
              />
            ) : (
              <div className="relative ludo-grid-15 bg-seat-amber-tint border-2 border-light-on-surface rounded-md overflow-hidden aspect-square">
                {renderYard4P('red', 1, 1)}
                {renderYard4P('green', 1, 10)}
                {renderYard4P('blue', 10, 1)}
                {renderYard4P('amber', 10, 10)}

                {/* Center 3x3 Home Finish */}
                <div
                  style={{ gridRow: '7 / span 3', gridColumn: '7 / span 3' }}
                  className="relative border border-light-on-surface overflow-hidden"
                >
                  <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
                    <polygon points="0,0 100,0 50,50" fill="#15803D" stroke="#181C1F" strokeWidth="2" />
                    <polygon points="100,0 100,100 50,50" fill="#D97706" stroke="#181C1F" strokeWidth="2" />
                    <polygon points="0,100 100,100 50,50" fill="#0284C7" stroke="#181C1F" strokeWidth="2" />
                    <polygon points="0,0 0,100 50,50" fill="#B91C1C" stroke="#181C1F" strokeWidth="2" />
                    {countFinished(game.tokens, 'green', 56) > 0 && (
                      <text x="50" y="24" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="800">
                        {countFinished(game.tokens, 'green', 56)}
                      </text>
                    )}
                    {countFinished(game.tokens, 'amber', 56) > 0 && (
                      <text x="78" y="55" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="800">
                        {countFinished(game.tokens, 'amber', 56)}
                      </text>
                    )}
                    {countFinished(game.tokens, 'blue', 56) > 0 && (
                      <text x="50" y="86" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="800">
                        {countFinished(game.tokens, 'blue', 56)}
                      </text>
                    )}
                    {countFinished(game.tokens, 'red', 56) > 0 && (
                      <text x="22" y="55" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="800">
                        {countFinished(game.tokens, 'red', 56)}
                      </text>
                    )}
                  </svg>
                </div>

                {/* Cross Track Cells */}
                {trackCells4P.map(({ r, c }) => {
                  const key = `${r},${c}`;
                  const cellTokens = trackTokensMap4P.get(key) ?? [];

                  let cellClass = 'bg-seat-amber-tint text-light-on-surface';
                  if (r === 7 && c >= 1 && c <= 5) cellClass = 'bg-seat-red';
                  else if (c === 7 && r >= 1 && r <= 5) cellClass = 'bg-seat-green';
                  else if (r === 7 && c >= 9 && c <= 13) cellClass = 'bg-seat-amber';
                  else if (c === 7 && r >= 9 && r <= 13) cellClass = 'bg-seat-blue';
                  else if (r === 6 && c === 1) cellClass = 'bg-seat-red text-light-on-primary';
                  else if (r === 1 && c === 8) cellClass = 'bg-seat-green text-light-on-primary';
                  else if (r === 8 && c === 13) cellClass = 'bg-seat-amber text-light-on-primary';
                  else if (r === 13 && c === 6) cellClass = 'bg-seat-blue text-light-on-primary';

                  const isSafe = SAFE_COORDS.has(key);
                  const isTrail = trailKey === key;
                  const topToken =
                    cellTokens.find(
                      (t) =>
                        hoppingTokenId === t.id ||
                        (isMyTurn && game.phase === 'MOVE' && game.legalTokenIds.includes(t.id))
                    ) ?? cellTokens[0];
                  const isSelectable =
                    !!topToken &&
                    isMyTurn &&
                    game.phase === 'MOVE' &&
                    game.legalTokenIds.includes(topToken.id);

                  return (
                    <div
                      key={key}
                      style={{ gridRow: r + 1, gridColumn: c + 1 }}
                      className={`flex items-center justify-center relative border-r border-b border-light-on-surface/35 ${cellClass}`}
                    >
                      {isTrail && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0.5 rounded-full bg-light-secondary-container/80 animate-trail-fade pointer-events-none"
                        />
                      )}

                      {!topToken && isSafe && (
                        <Star className="w-[62%] h-[62%] stroke-[2.2]" aria-hidden="true" />
                      )}
                      {!topToken && r === 7 && c === 0 && (
                        <ArrowRight className="w-[65%] h-[65%] text-seat-red stroke-[2.6]" aria-hidden="true" />
                      )}
                      {!topToken && r === 0 && c === 7 && (
                        <ArrowDown className="w-[65%] h-[65%] text-seat-green stroke-[2.6]" aria-hidden="true" />
                      )}
                      {!topToken && r === 7 && c === 14 && (
                        <ArrowLeft className="w-[65%] h-[65%] text-seat-amber stroke-[2.6]" aria-hidden="true" />
                      )}
                      {!topToken && r === 14 && c === 7 && (
                        <ArrowUp className="w-[65%] h-[65%] text-seat-blue stroke-[2.6]" aria-hidden="true" />
                      )}

                      {topToken &&
                        (isSelectable ? (
                          <button
                            type="button"
                            onClick={() => executeMove(topToken.id)}
                            aria-label={`Move ${SEAT_META[topToken.seat].label} coin by ${game.diceValue}`}
                            className="absolute inset-0 flex items-center justify-center z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                          >
                            <TokenSvg
                              fillHex={SEAT_META[topToken.seat].tokenFill}
                              isSelectable
                              isHopping={hoppingTokenId === topToken.id}
                              stackCount={cellTokens.length}
                              className="w-[88%] h-[88%]"
                            />
                          </button>
                        ) : (
                          <TokenSvg
                            fillHex={SEAT_META[topToken.seat].tokenFill}
                            isHopping={hoppingTokenId === topToken.id}
                            stackCount={cellTokens.length}
                            className="w-[84%] h-[84%]"
                          />
                        ))}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Bottom Player Seats */}
          {game.playerCount === 5 ? (
            <div className="flex items-start justify-around gap-gutter-sm px-2">
              {renderSeatBadge('blue', 'left', true)}
              {renderSeatBadge('purple', 'right', true)}
            </div>
          ) : (
            <div className="flex items-start justify-between gap-gutter-sm">
              {renderSeatBadge('blue', 'left')}
              {renderSeatBadge('amber', 'right')}
            </div>
          )}

          {/* Voice Toast + Quick Reactions */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span
              key={toastText}
              className="font-label text-label-sm text-dark-on-surface bg-dark-surface-container-high/90 px-3 py-1.5 rounded-full truncate max-w-[60%] animate-toast-pop"
            >
              {toastText}
            </span>

            <div className="flex items-center gap-1 shrink-0">
              {QUICK_REACTIONS.slice(0, 2).map((reaction) => (
                <button
                  key={reaction}
                  type="button"
                  onClick={() => handleReaction(reaction)}
                  className="min-h-[34px] px-2.5 py-1 rounded-full bg-dark-surface-container-high border border-light-secondary-container font-label text-[12px] text-dark-on-surface hover:bg-dark-surface-container-highest active:scale-95 transition whitespace-nowrap cursor-pointer"
                >
                  {reaction}
                </button>
              ))}
            </div>
          </div>
        </main>

        {/* Bottom Wooden Voice & Dice Dock */}
        <footer>
          <div className="p-2.5 sm:p-gutter-md rounded-xl bg-dark-surface-container-high border-2 border-light-secondary-container shadow-[0_4px_0_0_rgba(0,0,0,0.45)] flex items-center justify-between gap-2.5">
            {/* Dual Mic Control with live mini clarity level bars */}
            <button
              type="button"
              onClick={() => {
                handleMicToggle().catch(() => {});
              }}
              onPointerDown={() => {
                voiceRoomManager.unlockAudio();
                if (micStatus === 'live' && voiceMode === 'ptt') {
                  setIsPttHolding(true);
                  setIsMicMuted(false);
                  voiceEngine.setMuted(false);
                  setSpeakingSeat(mySeat);
                }
              }}
              onPointerUp={() => {
                if (micStatus === 'live' && voiceMode === 'ptt') {
                  setIsPttHolding(false);
                  setIsMicMuted(true);
                  voiceEngine.setMuted(true);
                  setSpeakingSeat(null);
                }
              }}
              onPointerLeave={() => {
                if (micStatus === 'live' && voiceMode === 'ptt') {
                  setIsPttHolding(false);
                  setIsMicMuted(true);
                  voiceEngine.setMuted(true);
                }
              }}
              className={`min-h-[48px] inline-flex items-center gap-1.5 px-3 py-2 rounded-full border-[1.5px] border-light-surface-container-lowest transition whitespace-nowrap shrink-0 cursor-pointer ${
                micStatus === 'denied' || micStatus === 'fallback'
                  ? 'bg-seat-red text-white'
                  : micStatus === 'live' && voiceMode === 'open' && !isMicMuted
                  ? 'bg-voice-live text-light-on-primary'
                  : isPttHolding
                  ? 'bg-voice-live text-light-on-primary scale-95'
                  : 'bg-light-secondary text-light-on-secondary'
              }`}
            >
              {isMicMuted || micStatus !== 'live' ? (
                <MicOff className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Mic className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
              <span className="font-label text-label-sm">
                {micStatus === 'denied' || micStatus === 'fallback'
                  ? 'Retry Mic'
                  : micStatus !== 'live'
                  ? 'Enable Mic'
                  : voiceMode === 'open' && !isMicMuted
                  ? voiceSnap && voiceSnap.connectedPeerUids.length > 0
                    ? `Live (${voiceSnap.connectedPeerUids.length})`
                    : 'Mic ON'
                  : isPttHolding
                  ? 'Talking...'
                  : 'Hold Talk'}
              </span>
              {micStatus === 'live' && voiceMode === 'open' && !isMicMuted && (
                <span className="flex items-end gap-[2px] h-3.5 w-3" aria-hidden="true">
                  {[0.4, 0.8, 0.55].map((mul, i) => (
                    <span
                      key={i}
                      style={{
                        height: `${Math.max(25, Math.min(100, Math.round((micLevel || 0.25) * 100 * mul)))}%`,
                      }}
                      className="w-[2.5px] rounded-full bg-white transition-[height] duration-100"
                    />
                  ))}
                </span>
              )}
            </button>

            {/* Tactile Roll Dice Button */}
            <button
              type="button"
              disabled={!isMyTurn || game.phase !== 'ROLL' || isRolling}
              onClick={() => performRoll(false)}
              className={`flex-1 min-h-[48px] inline-flex items-center justify-center gap-gutter-sm px-4 py-2 rounded-full border-2 border-light-surface-container-lowest transition-transform whitespace-nowrap ${
                isMyTurn && game.phase === 'ROLL'
                  ? 'bg-light-secondary-container text-light-on-secondary-container shadow-[0_3px_0_0_rgba(0,0,0,0.35)] hover:brightness-105 active:translate-y-[2px] active:shadow-none cursor-pointer'
                  : 'bg-dark-surface-container-highest text-dark-on-surface-variant opacity-90 cursor-default'
              }`}
            >
              <DiceFace value={game.diceValue} rolling={isRolling} sizeClass="w-7 h-7" />
              <span className="font-label text-label-lg">{rollLabel}</span>
            </button>
          </div>
        </footer>
      </div>

      {/* HD Voice Clarity Sheet */}
      <VoiceClaritySheet
        open={showVoiceSheet}
        onClose={() => setShowVoiceSheet(false)}
        settings={voiceSettings}
        onChangeSettings={onVoiceSettingsChange}
        micStatus={micStatus}
        micLevel={micLevel}
        micError={micError}
        voiceSnap={voiceSnap}
        onToggleLiveMic={onToggleLiveMic}
        seats={activeSeats}
        onToggleSeatMute={handleToggleSeatMute}
      />

      {/* Mid-match WhatsApp & Link Invite Sheet */}
      <InviteShareSheet
        open={showInviteSheet}
        onClose={() => setShowInviteSheet(false)}
        isOnline={isOnline}
        payload={{
          code: room.code,
          roomName: room.name,
          playerCount: room.playerCount,
          modeTitle: MODE_LABELS[room.mode].title,
          hostHandle: activeSeats.find((s) => s.isHost)?.handle,
        }}
      />

      {/* Real-time Room Chat Sheet */}
      <GameChatSheet
        open={showChatSheet}
        onClose={() => toggleChat(false)}
        roomCode={room.code}
        myUid={myUid}
        mySeat={mySeat}
        messages={chatMessages}
        onSendMessage={(text) => onSendChatMessage?.(text)}
      />

      {/* Game Over / Victory Modal */}
      {game.phase === 'GAME_OVER' && (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="victory-title"
        >
          <div className="w-full max-w-sm p-gutter-xl rounded-xl bg-light-surface-container-lowest text-light-on-surface border-2 border-light-secondary-container shadow-[0_8px_0_0_rgba(0,0,0,0.38)] flex flex-col gap-gutter-md animate-sheet-up">
            <div className="flex flex-col items-center text-center gap-gutter-xs">
              <span className="w-14 h-14 rounded-full bg-seat-amber-tint text-seat-amber border-2 border-seat-amber flex items-center justify-center">
                <Trophy className="w-7 h-7" aria-hidden="true" />
              </span>
              <h2 id="victory-title" className="font-display text-headline-lg text-light-on-surface">
                {game.winner === mySeat || game.winningTeam?.includes(mySeat)
                  ? 'You Won!'
                  : `${seatLookup[game.winner ?? 'red'].name} Wins!`}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {game.mode === '2v2'
                  ? `Team ${game.winningTeam?.map((s) => SEAT_META[s].label).join(' + ')} took the table!`
                  : `Finished ${game.targetHomeToWin} coins home first`}
              </p>
            </div>

            <div className="flex flex-col gap-1.5 border-y border-light-outline-variant py-gutter-sm">
              {standings.map((row, idx) => (
                <div key={row.seat} className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant w-4 tabular-nums">
                      {idx + 1}.
                    </span>
                    <Avatar
                      src={row.info.avatarUrl}
                      alt={row.info.name}
                      seat={row.seat}
                      sizeClass="w-7 h-7"
                    />
                    <span className="font-label text-label-sm text-light-on-surface truncate">
                      {row.seat === mySeat ? 'You' : row.info.handle}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {row.home}/{game.targetHomeToWin} home · {row.captures} cap
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <button
                type="button"
                onClick={handleRestart}
                className="w-full min-h-[46px] rounded-full bg-light-primary text-light-on-primary font-label text-label-lg border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[1px] active:shadow-none transition-transform cursor-pointer"
              >
                {isOnline ? 'New Online Match' : 'Play Again'}
              </button>
              <button
                type="button"
                onClick={onBackToRoom}
                className="w-full min-h-[42px] rounded-full bg-light-surface-container-low text-light-on-surface font-label text-label-sm border-[1.5px] border-light-outline-variant hover:bg-light-surface-container cursor-pointer"
              >
                {isOnline ? 'Back to Home' : 'Back to Voice Room'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
