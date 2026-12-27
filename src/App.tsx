import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { useAuth } from './components/AuthContext';
import { FriendsScreen } from './components/FriendsScreen';
import { GameBoardScreen } from './components/GameBoardScreen';
import { HomeScreen } from './components/HomeScreen';
import { MicPermissionPrompt } from './components/MicPermissionPrompt';
import { RoomScreen } from './components/RoomScreen';
import {
  DEFAULT_SEATS,
  DEFAULT_VOICE_SETTINGS,
  DIFFICULTY_META,
  generateRoomCode,
} from './data/assets';
import {
  addFriendByCode,
  removeFriend,
  subscribeMyFriends,
  type FriendEntry,
} from './game/friendsService';
import {
  createOnlineRoom,
  joinOnlineRoomByCode,
  onlineDocToRoomConfig,
  passOfflineTurn,
  pushOnlineMove,
  recordMatchOutcome,
  sanitizeRoomCode,
  startOnlineMatch,
  subscribeOnlineRoom,
  updateOnlineDifficulty,
  updateOnlineRoomConfig,
  updateOnlineTurnSeconds,
  type OnlineRoomDoc,
} from './game/onlineRoomService';
import {
  sendRoomMessage,
  subscribeRoomMessages,
  type RoomChatMessage,
} from './game/roomChatService';
import { sound } from './game/sound';
import { voiceEngine, type MicStatus } from './game/voiceEngine';
import { voiceRoomManager, type VoiceRoomSnapshot } from './game/voiceRoomManager';
import { extractRoomCode } from './utils/invite';
import type {
  GameDifficulty,
  GameMode,
  LudoGameState,
  PlayerCount,
  RoomConfig,
  Screen,
  SeatColor,
  VoiceMode,
  VoiceSettings,
} from './game/types';

function createLocalRoom(
  code: string,
  name: string,
  mode: GameMode,
  playerCount: PlayerCount,
  voiceMode: VoiceMode,
  difficulty: GameDifficulty = 'medium',
  fillAllSeats = false
): RoomConfig {
  const effectiveMode: GameMode = playerCount === 5 && mode === '2v2' ? 'classic' : mode;
  return {
    code,
    name,
    mode: effectiveMode,
    playerCount,
    voiceMode,
    difficulty,
    turnSeconds: DIFFICULTY_META[difficulty].turnSeconds,
    seats: DEFAULT_SEATS.map((s) => ({
      ...s,
      isEmpty: fillAllSeats ? false : s.isEmpty,
      isReady: fillAllSeats ? true : s.isReady,
    })),
  };
}

const DIFFICULTY_STORAGE_KEY = 'ludovox_difficulty';

function loadSavedDifficulty(): GameDifficulty {
  try {
    const val = window.localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    if (val === 'easy' || val === 'medium' || val === 'hard') return val;
  } catch {
    // ignore storage errors
  }
  return 'medium';
}

export default function App() {
  const { user, profile, authReady, refreshProfile } = useAuth();
  const isVerifiedOnlineUser = authReady && !!user && user.emailVerified;

  const [screen, setScreen] = useState<Screen>('home');
  const [preferredVoice, setPreferredVoice] = useState<VoiceMode>('open');
  const [preferredCount, setPreferredCount] = useState<PlayerCount>(4);
  const [preferredDifficulty, setPreferredDifficulty] = useState<GameDifficulty>(loadSavedDifficulty);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [micStatus, setMicStatus] = useState<MicStatus>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState('');
  const [voiceSnap, setVoiceSnap] = useState<VoiceRoomSnapshot>(() => voiceRoomManager.getSnapshot());
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [room, setRoom] = useState<RoomConfig>(() =>
    createLocalRoom(generateRoomCode(), 'Friends Voice Room', 'classic', 4, 'open', loadSavedDifficulty(), false)
  );
  const [boardPreset, setBoardPreset] = useState<'fresh' | 'midmatch'>('fresh');
  const [activeOnlineCode, setActiveOnlineCode] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineRoomDoc | null>(null);
  const [mySeat, setMySeat] = useState<SeatColor>('blue');
  const [joinError, setJoinError] = useState('');
  const [invitedCode, setInvitedCode] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [showMicPrompt, setShowMicPrompt] = useState(false);
  const [justInstalledApp, setJustInstalledApp] = useState(false);

  const pendingInviteRef = useRef<string | null>(null);
  const autoMicAttemptedRef = useRef<string | null>(null);
  const chatOpenRef = useRef(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const chatInitializedRef = useRef(false);

  const clearUrlInvite = useCallback(() => {
    setInvitedCode(null);
    pendingInviteRef.current = null;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore in restricted contexts
    }
  }, []);

  // Read ?room=VOX-xxx once on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawInvite = params.get('room');
    const extracted = rawInvite ? extractRoomCode(rawInvite) : null;
    if (extracted) {
      pendingInviteRef.current = extracted;
      setInvitedCode(extracted);
    }
  }, []);

  // Subscribe to real-time HD Voice engine meter, stream, and WebRTC mesh room state
  useEffect(() => {
    const unsubLevel = voiceEngine.subscribe((level, status, err) => {
      setMicLevel(level);
      setMicStatus(status);
      setMicError(err);
    });
    const unsubStream = voiceEngine.subscribeStream((stream) => {
      voiceRoomManager.attachLocalStream(stream);
    });
    const unsubRoom = voiceRoomManager.subscribe((snap) => {
      setVoiceSnap(snap);
    });
    return () => {
      unsubLevel();
      unsubStream();
      unsubRoom();
      voiceRoomManager.leaveRoom();
      voiceEngine.stop();
    };
  }, []);

  // Join / update real full-mesh WebRTC voice room for ALL seated members (including host!)
  const memberKey = onlineDoc?.memberUids?.join(',') ?? '';
  useEffect(() => {
    if (isVerifiedOnlineUser && user?.uid && onlineDoc && (screen === 'room' || screen === 'board')) {
      voiceRoomManager.joinRoom(onlineDoc.code, user.uid, onlineDoc.memberUids);
      // Only auto-start mic without a tap if permission is ALREADY 'granted' —
      // calling getUserMedia inside useEffect on mobile before user grants it causes NotAllowedError!
      const attemptKey = `${onlineDoc.code}-${user.uid}`;
      if (
        onlineDoc.voiceMode === 'open' &&
        autoMicAttemptedRef.current !== attemptKey &&
        voiceEngine.getStatus() === 'idle'
      ) {
        autoMicAttemptedRef.current = attemptKey;
        voiceEngine
          .checkPermissionState()
          .then((perm) => {
            if (perm === 'granted' && voiceEngine.getStatus() === 'idle') {
              voiceEngine.setMuted(false);
              voiceEngine.start(voiceSettings).catch(() => {});
            } else if (perm !== 'granted') {
              setJustInstalledApp(false);
              setShowMicPrompt(true);
            }
          })
          .catch(() => {});
      }
    } else {
      autoMicAttemptedRef.current = null;
      voiceRoomManager.leaveRoom();
    }
  }, [isVerifiedOnlineUser, user?.uid, onlineDoc?.code, onlineDoc?.voiceMode, memberKey, screen]);

  // Auto-start mic the moment the user changes Blocked -> Allow in phone/browser settings
  useEffect(() => {
    if (screen !== 'room' && screen !== 'board') return;
    return voiceEngine.watchPermissionChange(() => {
      setShowMicPrompt(false);
      voiceEngine.setMuted(false);
      voiceEngine.start(voiceSettings).catch(() => {});
    });
  }, [screen, voiceSettings]);

  // Ask for microphone permission right when the app is installed or first launched as an installed app
  useEffect(() => {
    const MIC_PROMPT_DISMISSED_KEY = 'ludovox_mic_prompt_dismissed';
    const checkStandaloneMic = async () => {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      if (!isStandalone) return;
      try {
        if (window.localStorage.getItem(MIC_PROMPT_DISMISSED_KEY) === '1') return;
      } catch {
        // ignore storage errors
      }
      const perm = await voiceEngine.checkPermissionState();
      if (perm !== 'granted') {
        setJustInstalledApp(false);
        setShowMicPrompt(true);
      }
    };

    checkStandaloneMic().catch(() => {});

    const onAppInstalled = () => {
      try {
        window.localStorage.removeItem(MIC_PROMPT_DISMISSED_KEY);
      } catch {
        // ignore storage errors
      }
      setJustInstalledApp(true);
      setShowMicPrompt(true);
    };

    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // Subscribe to real-time in-game room messages visible to ALL seated members
  useEffect(() => {
    if (!isVerifiedOnlineUser || !user?.uid || !onlineDoc?.code || (screen !== 'room' && screen !== 'board')) {
      setChatMessages([]);
      setUnreadChatCount(0);
      seenMsgIdsRef.current.clear();
      chatInitializedRef.current = false;
      return;
    }

    const unsub = subscribeRoomMessages(onlineDoc.code, (list) => {
      if (!chatInitializedRef.current) {
        chatInitializedRef.current = true;
        list.forEach((m) => seenMsgIdsRef.current.add(m.id));
        setChatMessages(list);
        return;
      }
      let newFromOthers = 0;
      for (const m of list) {
        if (!seenMsgIdsRef.current.has(m.id)) {
          seenMsgIdsRef.current.add(m.id);
          if (m.senderUid !== user.uid && !chatOpenRef.current) {
            newFromOthers += 1;
          }
        }
      }
      setChatMessages(list);
      if (newFromOthers > 0) {
        setUnreadChatCount((prev) => prev + newFromOthers);
      }
    });

    return () => unsub();
  }, [isVerifiedOnlineUser, user?.uid, onlineDoc?.code, screen]);

  // Sync audio master volume slider for both sound effects and live voice chat
  useEffect(() => {
    sound.setVolume(voiceSettings.outputVolume);
    voiceRoomManager.setOutputVolume(voiceSettings.outputVolume);
  }, [voiceSettings.outputVolume]);

  // Subscribe to the current user's personal Firestore friends list
  useEffect(() => {
    if (!isVerifiedOnlineUser || !user?.uid) {
      setFriends([]);
      return;
    }
    const unsub = subscribeMyFriends(
      user.uid,
      (list) => setFriends(list),
      (err) => console.warn('Friends listener error:', err)
    );
    return () => unsub();
  }, [isVerifiedOnlineUser, user?.uid]);

  // Clear online room if user signs out
  useEffect(() => {
    if (!isVerifiedOnlineUser && activeOnlineCode) {
      setActiveOnlineCode(null);
      setOnlineDoc(null);
      setMySeat('blue');
    }
  }, [isVerifiedOnlineUser, activeOnlineCode]);

  // Subscribe to active online Firestore room
  useEffect(() => {
    if (!isVerifiedOnlineUser || !activeOnlineCode) return;
    const unsub = subscribeOnlineRoom(
      activeOnlineCode,
      (docData) => {
        if (!docData) {
          setOnlineDoc(null);
          return;
        }
        setOnlineDoc(docData);
        setRoom(onlineDocToRoomConfig(docData, user?.uid));
        const seatEntries = Object.entries(docData.seats);
        const foundSeat = seatEntries.find(([, s]) => s.uid === user?.uid)?.[0] as
          | SeatColor
          | undefined;
        if (foundSeat) setMySeat(foundSeat);
      },
      (err) => console.warn('Room listener error:', err)
    );
    return () => unsub();
  }, [isVerifiedOnlineUser, activeOnlineCode, user?.uid]);

  // Auto-transition every player in the room to board once match starts
  useEffect(() => {
    if (screen === 'room' && onlineDoc?.status === 'playing') {
      setBoardPreset('fresh');
      setScreen('board');
    }
  }, [screen, onlineDoc?.status]);

  const isHost = !onlineDoc || (!!user && onlineDoc.hostUid === user.uid);

  const handleEnsureMicLive = useCallback(async (): Promise<MicStatus> => {
    voiceRoomManager.unlockAudio();
    if (voiceEngine.getStatus() === 'live') return 'live';
    return await voiceEngine.start(voiceSettings);
  }, [voiceSettings]);

  const handleToggleLiveMic = async () => {
    sound.click(true);
    voiceRoomManager.unlockAudio();
    if (micStatus !== 'live') {
      voiceEngine.setMuted(false);
      const next = await voiceEngine.start(voiceSettings);
      if (next === 'denied') {
        setJustInstalledApp(false);
        setShowMicPrompt(true);
      }
    } else {
      voiceEngine.stop();
    }
  };

  const handleTogglePeerMute = useCallback(
    (seat: SeatColor, muted: boolean) => {
      const remoteUid = onlineDoc?.seats?.[seat]?.uid;
      if (remoteUid && remoteUid !== user?.uid) {
        voiceRoomManager.setPeerMuted(remoteUid, muted);
      } else if (remoteUid === user?.uid) {
        voiceEngine.setMuted(muted);
      }
    },
    [onlineDoc, user?.uid]
  );

  const handleVoiceSettingsChange = (next: VoiceSettings) => {
    setVoiceSettings(next);
    voiceRoomManager.setOutputVolume(next.outputVolume);
    if (micStatus === 'live') {
      voiceEngine.start(next).catch(() => {});
    }
  };

  const handleChatOpenChange = useCallback((open: boolean) => {
    chatOpenRef.current = open;
    if (open) setUnreadChatCount(0);
  }, []);

  const handleSendChatMessage = useCallback(
    async (text: string) => {
      const clean = text.trim().slice(0, 200);
      if (!clean) return;
      if (isVerifiedOnlineUser && user?.uid && onlineDoc?.code) {
        await sendRoomMessage({
          roomCode: onlineDoc.code,
          senderUid: user.uid,
          senderName: profile?.displayName || user.displayName || 'Player',
          senderHandle: profile?.handle || '@player',
          senderSeat: mySeat,
          text: clean,
        });
        return;
      }
      // Offline/local fallback message
      setChatMessages((prev) => [
        ...prev.slice(-39),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderUid: 'local',
          senderName: 'You',
          senderHandle: 'You',
          senderSeat: mySeat,
          text: clean,
          createdAtMs: Date.now(),
        },
      ]);
    },
    [isVerifiedOnlineUser, user, onlineDoc?.code, profile, mySeat]
  );

  const handleAllowMicFromPrompt = useCallback(async (): Promise<MicStatus> => {
    voiceRoomManager.unlockAudio();
    voiceEngine.setMuted(false);
    const status = await voiceEngine.start(voiceSettings);
    if (status === 'live') {
      try {
        window.localStorage.setItem('ludovox_mic_prompt_dismissed', '1');
      } catch {
        // ignore
      }
    }
    return status;
  }, [voiceSettings]);

  const handleDismissMicPrompt = useCallback(() => {
    setShowMicPrompt(false);
    try {
      window.localStorage.setItem('ludovox_mic_prompt_dismissed', '1');
    } catch {
      // ignore
    }
  }, []);

  const leaveOnlineRoom = useCallback(() => {
    setActiveOnlineCode(null);
    setOnlineDoc(null);
    setMySeat('blue');
    setChatMessages([]);
    setUnreadChatCount(0);
  }, []);

  const navigate = (next: Screen) => {
    sound.click();
    if (next === 'home' || next === 'friends') {
      leaveOnlineRoom();
    }
    setScreen(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleDifficultySelect = useCallback((next: GameDifficulty) => {
    setPreferredDifficulty(next);
    try {
      window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleCreateRoom = async (options?: {
    name?: string;
    mode?: GameMode;
    voiceMode?: VoiceMode;
    playerCount?: PlayerCount;
    difficulty?: GameDifficulty;
  }) => {
    sound.click(true);
    voiceRoomManager.unlockAudio();
    setJoinError('');
    const code = generateRoomCode();
    const count = options?.playerCount ?? preferredCount;
    const mode = options?.mode ?? 'classic';
    const voice = options?.voiceMode ?? preferredVoice;
    const difficulty = options?.difficulty ?? preferredDifficulty;

    if (isVerifiedOnlineUser && profile) {
      const roomName =
        options?.name ?? `${profile.displayName.split(' ')[0]}'s ${count}P Room`;
      try {
        const created = await createOnlineRoom({
          code,
          name: roomName,
          mode,
          playerCount: count,
          voiceMode: voice,
          difficulty,
          host: profile,
        });
        setActiveOnlineCode(created.code);
        setOnlineDoc(created);
        setMySeat('blue');
        setRoom(onlineDocToRoomConfig(created, profile.uid));
        setScreen('room');
        return;
      } catch (err) {
        console.warn('Online room creation failed:', err);
        setJoinError('Could not create online room — check internet connection and try again.');
        return;
      }
    }

    leaveOnlineRoom();
    setRoom(
      createLocalRoom(
        code,
        options?.name ?? (count === 5 ? '5P Voice Room' : 'Voice Room'),
        mode,
        count,
        voice,
        difficulty,
        false
      )
    );
    setScreen('room');
  };

  const handleJoinByCode = useCallback(
    async (rawCode: string) => {
      sound.click(true);
      voiceRoomManager.unlockAudio();
      setJoinError('');
      const extracted = extractRoomCode(rawCode);
      if (!extracted) {
        setJoinError('Enter a valid room code like VOX-842 or paste an invite link.');
        return;
      }
      const code = sanitizeRoomCode(extracted);

      if (!isVerifiedOnlineUser || !profile) {
        setJoinError(`Sign in with Google above to join friend room ${code}.`);
        return;
      }

      try {
        const joined = await joinOnlineRoomByCode(code, profile);
        if (joined) {
          clearUrlInvite();
          setActiveOnlineCode(joined.doc.code);
          setOnlineDoc(joined.doc);
          setMySeat(joined.mySeat);
          setRoom(onlineDocToRoomConfig(joined.doc, profile.uid));
          setBoardPreset('fresh');
          setScreen(joined.doc.status === 'playing' ? 'board' : 'room');
          return;
        }
        setJoinError(`Room ${code} was not found, already started, or is full.`);
      } catch (err) {
        console.warn('Online join error:', err);
        setJoinError('Could not join room. Check the code and your internet connection.');
      }
    },
    [clearUrlInvite, isVerifiedOnlineUser, profile]
  );

  // Auto-join URL ?room=VOX-xxx invite once profile is loaded
  useEffect(() => {
    if (!pendingInviteRef.current) return;
    if (isVerifiedOnlineUser && profile) {
      const code = pendingInviteRef.current;
      pendingInviteRef.current = null;
      handleJoinByCode(code).catch(() => {});
    }
  }, [isVerifiedOnlineUser, profile, handleJoinByCode]);

  const handleQuickPlayOffline = (mode: GameMode, count: PlayerCount, label: string) => {
    sound.click(true);
    leaveOnlineRoom();
    setRoom(createLocalRoom(generateRoomCode(), label, mode, count, 'open', preferredDifficulty, true));
    setBoardPreset('fresh');
    setScreen('board');
  };

  const handleAddFriend = async (code: string) => {
    if (!isVerifiedOnlineUser || !user?.uid) {
      return { ok: false as const, error: 'Sign in with Google first to add friends.' };
    }
    return await addFriendByCode(user.uid, code);
  };

  const handleRemoveFriend = async (friendUid: string) => {
    if (!isVerifiedOnlineUser || !user?.uid) return;
    await removeFriend(user.uid, friendUid);
  };

  const handleInviteFriendToRoom = (friend: FriendEntry) => {
    handleCreateRoom({
      name: `Room with ${friend.displayName.split(' ')[0]}`,
      playerCount: preferredCount,
      mode: 'classic',
      voiceMode: 'open',
      difficulty: preferredDifficulty,
    }).catch(() => {});
  };

  const handleUpdateOnlineConfig = async (patch: {
    playerCount?: PlayerCount;
    voiceMode?: VoiceMode;
    mode?: GameMode;
    difficulty?: GameDifficulty;
    turnSeconds?: number;
  }) => {
    if (!onlineDoc || !isHost) return;
    sound.click();
    if (patch.difficulty) handleDifficultySelect(patch.difficulty);
    await updateOnlineRoomConfig(onlineDoc.code, patch).catch((err) =>
      console.warn('Could not update room config:', err)
    );
  };

  const handleChangeDifficultyLive = async (next: GameDifficulty) => {
    handleDifficultySelect(next);
    const nextSeconds = DIFFICULTY_META[next].turnSeconds;
    setRoom((prev) => ({
      ...prev,
      difficulty: next,
      turnSeconds: nextSeconds,
    }));
    if (onlineDoc && isHost) {
      await updateOnlineDifficulty(onlineDoc.code, next).catch((err) =>
        console.warn('Could not update match difficulty:', err)
      );
    }
  };

  const handleChangeTurnSecondsLive = async (nextSeconds: number) => {
    const clamped = Math.min(120, Math.max(15, Math.round(nextSeconds)));
    setRoom((prev) => ({
      ...prev,
      turnSeconds: clamped,
    }));
    if (onlineDoc && isHost) {
      await updateOnlineTurnSeconds(onlineDoc.code, clamped).catch((err) =>
        console.warn('Could not update dice time:', err)
      );
    }
  };

  const handleStartFromRoom = async () => {
    sound.click(true);
    voiceRoomManager.unlockAudio();
    if (onlineDoc && activeOnlineCode) {
      await startOnlineMatch(onlineDoc).catch((err) =>
        console.warn('Could not start online match:', err)
      );
      setBoardPreset('fresh');
      setScreen('board');
      return;
    }
    setBoardPreset('fresh');
    setScreen('board');
  };

  const handlePushOnlineMove = useCallback(
    (
      nextState: LudoGameState,
      moveMeta?: {
        lastMoveId: number;
        lastMovedSeat: SeatColor;
        lastMovedTokenId: string;
        lastMovedSteps: number;
      }
    ) => {
      if (!activeOnlineCode) return;
      const turnSec = onlineDoc?.turnSeconds ?? room.turnSeconds;
      pushOnlineMove(activeOnlineCode, nextState, turnSec, moveMeta).catch((err) =>
        console.warn('Could not sync move:', err)
      );
    },
    [activeOnlineCode, onlineDoc?.turnSeconds, room.turnSeconds]
  );

  const handlePassOfflineTurn = useCallback(
    (params: {
      timedOutSeat: SeatColor;
      timedOutName: string;
      nextLives: Record<string, number>;
      nextAbsent: Record<string, boolean>;
      nextTurn: SeatColor;
      winnerSeat: SeatColor | null;
    }) => {
      if (!onlineDoc) return;
      passOfflineTurn({ roomDoc: onlineDoc, ...params }).catch((err) =>
        console.warn('Could not pass timed-out turn:', err)
      );
    },
    [onlineDoc]
  );

  const handleRecordOutcome = useCallback(
    (didWin: boolean) => {
      if (!user) return;
      recordMatchOutcome(user.uid, didWin)
        .then(() => refreshProfile())
        .catch(() => {});
    },
    [refreshProfile, user]
  );

  const handlePlayAgainNewRoom = async () => {
    const prevMode = room.mode;
    const prevCount = room.playerCount;
    const prevVoice = room.voiceMode;
    const prevDiff = room.difficulty;
    leaveOnlineRoom();
    await handleCreateRoom({
      mode: prevMode,
      playerCount: prevCount,
      voiceMode: prevVoice,
      difficulty: prevDiff,
    });
  };

  if (screen === 'board') {
    return (
      <>
        <GameBoardScreen
          key={`${onlineDoc ? `online-${onlineDoc.code}` : `local-${room.code}`}-${room.mode}-${room.playerCount}-${boardPreset}`}
          room={room}
          initialPreset={boardPreset}
          voiceSettings={voiceSettings}
          micStatus={micStatus}
          micLevel={micLevel}
          micError={micError}
          voiceSnap={voiceSnap}
          onlineDoc={onlineDoc}
          mySeat={onlineDoc ? mySeat : 'blue'}
          myUid={onlineDoc ? user?.uid : 'local'}
          isHost={isHost}
          chatMessages={chatMessages}
          unreadChatCount={unreadChatCount}
          onChatOpenChange={handleChatOpenChange}
          onSendChatMessage={handleSendChatMessage}
          onVoiceSettingsChange={handleVoiceSettingsChange}
          onToggleLiveMic={handleToggleLiveMic}
          onEnsureMicLive={handleEnsureMicLive}
          onTogglePeerMute={handleTogglePeerMute}
          onUpdateRoom={setRoom}
          onPushOnlineMove={handlePushOnlineMove}
          onPassOfflineTurn={handlePassOfflineTurn}
          onPlayAgainNewRoom={handlePlayAgainNewRoom}
          onRecordOutcome={handleRecordOutcome}
          onChangeDifficulty={(next) => {
            handleChangeDifficultyLive(next).catch(() => {});
          }}
          onChangeTurnSeconds={(sec) => {
            handleChangeTurnSecondsLive(sec).catch(() => {});
          }}
          onLeave={() => navigate('home')}
          onBackToRoom={() => navigate(onlineDoc ? 'home' : 'room')}
        />
        <MicPermissionPrompt
          open={showMicPrompt}
          micStatus={micStatus}
          justInstalled={justInstalledApp}
          onAllow={handleAllowMicFromPrompt}
          onClose={handleDismissMicPrompt}
        />
      </>
    );
  }

  return (
    <AppShell
      activeScreen={screen}
      onNavigate={navigate}
      onQuickCreate={() => handleCreateRoom()}
    >
      {screen === 'home' && (
        <HomeScreen
          voiceMode={preferredVoice}
          playerCount={preferredCount}
          difficulty={preferredDifficulty}
          friends={friends}
          joinError={joinError}
          invitedCode={invitedCode}
          onDismissInvite={clearUrlInvite}
          onVoiceModeChange={(m) => {
            sound.micToggle(m === 'open');
            setPreferredVoice(m);
          }}
          onPlayerCountChange={(c) => {
            sound.click();
            setPreferredCount(c);
          }}
          onDifficultyChange={(d) => {
            sound.click();
            handleDifficultySelect(d);
          }}
          onCreateRoom={(opts) => {
            handleCreateRoom(opts).catch(() => {});
          }}
          onJoinByCode={(code) => {
            handleJoinByCode(code).catch(() => {});
          }}
          onQuickPlayOffline={handleQuickPlayOffline}
          onOpenFriends={() => navigate('friends')}
          onInviteFriend={handleInviteFriendToRoom}
        />
      )}

      {screen === 'friends' && (
        <FriendsScreen
          friends={friends}
          onAddFriend={handleAddFriend}
          onRemoveFriend={handleRemoveFriend}
          onInviteFriendToRoom={handleInviteFriendToRoom}
          onJoinByRoomCode={(code) => {
            handleJoinByCode(code).catch(() => {});
          }}
        />
      )}

      {screen === 'room' && (
        <RoomScreen
          room={room}
          voiceSettings={voiceSettings}
          micStatus={micStatus}
          micLevel={micLevel}
          micError={micError}
          voiceSnap={voiceSnap}
          isOnline={!!onlineDoc}
          isHost={isHost}
          mySeat={onlineDoc ? mySeat : 'blue'}
          myUid={onlineDoc ? user?.uid : 'local'}
          onlineSeatUids={
            onlineDoc
              ? (Object.fromEntries(
                  Object.entries(onlineDoc.seats).map(([seat, s]) => [seat, s.uid])
                ) as Partial<Record<SeatColor, string>>)
              : undefined
          }
          onlineMembersCount={onlineDoc?.memberUids.length ?? 1}
          chatMessages={chatMessages}
          unreadChatCount={unreadChatCount}
          onChatOpenChange={handleChatOpenChange}
          onSendChatMessage={handleSendChatMessage}
          onVoiceSettingsChange={handleVoiceSettingsChange}
          onToggleLiveMic={handleToggleLiveMic}
          onTogglePeerMute={handleTogglePeerMute}
          onUpdateRoom={setRoom}
          onUpdateOnlineConfig={(patch) => {
            handleUpdateOnlineConfig(patch).catch(() => {});
          }}
          onStartGame={() => {
            handleStartFromRoom().catch(() => {});
          }}
        />
      )}

      <MicPermissionPrompt
        open={showMicPrompt}
        micStatus={micStatus}
        justInstalled={justInstalledApp}
        onAllow={handleAllowMicFromPrompt}
        onClose={handleDismissMicPrompt}
      />
    </AppShell>
  );
}
