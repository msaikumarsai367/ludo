import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { useAuth } from './components/AuthContext';
import { GameBoardScreen } from './components/GameBoardScreen';
import { HomeScreen } from './components/HomeScreen';
import { LobbiesScreen } from './components/LobbiesScreen';
import { RoomScreen } from './components/RoomScreen';
import {
  DEFAULT_SEATS,
  DEFAULT_VOICE_SETTINGS,
  DIFFICULTY_META,
  generateRoomCode,
  INITIAL_LOBBIES,
  MODE_LABELS,
} from './data/assets';
import {
  addBotToOnlineRoom,
  createOnlineRoom,
  joinOnlineRoomByCode,
  onlineDocToLobbyTable,
  onlineDocToRoomConfig,
  pushOnlineMove,
  recordMatchOutcome,
  sanitizeRoomCode,
  startOnlineMatch,
  subscribeOnlineRoom,
  subscribePublicLobbies,
  updateOnlineDifficulty,
  updateOnlineRoomConfig,
  type OnlineRoomDoc,
} from './game/onlineRoomService';
import { sound } from './game/sound';
import { voiceEngine, type MicStatus } from './game/voiceEngine';
import { voiceRoomManager, type VoiceRoomSnapshot } from './game/voiceRoomManager';
import { extractRoomCode } from './utils/invite';
import type {
  GameDifficulty,
  GameMode,
  LobbyTable,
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
  const [voiceSnap, setVoiceSnap] = useState<VoiceRoomSnapshot>(() => voiceRoomManager.getSnapshot());
  const [lobbies, setLobbies] = useState<LobbyTable[]>(INITIAL_LOBBIES);
  const [onlineDocs, setOnlineDocs] = useState<OnlineRoomDoc[]>([]);
  const [lobbyInitialFilter, setLobbyInitialFilter] = useState<
    'all' | '4p' | '5p' | 'open' | 'ptt' | 'quick'
  >('all');
  const [room, setRoom] = useState<RoomConfig>(() =>
    createLocalRoom('VOX-842', 'Midnight Chai Table', 'classic', 4, 'open', loadSavedDifficulty(), false)
  );
  const [boardPreset, setBoardPreset] = useState<'fresh' | 'midmatch'>('midmatch');
  const [activeOnlineCode, setActiveOnlineCode] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineRoomDoc | null>(null);
  const [mySeat, setMySeat] = useState<SeatColor>('blue');
  const [joinError, setJoinError] = useState('');
  const [invitedCode, setInvitedCode] = useState<string | null>(null);

  const pendingInviteRef = useRef<string | null>(null);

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

  // Subscribe to real-time HD Voice engine meter, stream, and WebRTC voice room state
  useEffect(() => {
    const unsubLevel = voiceEngine.subscribe((level, status) => {
      setMicLevel(level);
      setMicStatus(status);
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

  // Join / update real WebRTC peer-to-peer voice room whenever onlineDoc members change
  useEffect(() => {
    if (isVerifiedOnlineUser && user?.uid && onlineDoc && (screen === 'room' || screen === 'board')) {
      voiceRoomManager.joinRoom(onlineDoc.code, user.uid, onlineDoc.memberUids);
    } else {
      voiceRoomManager.leaveRoom();
    }
  }, [isVerifiedOnlineUser, user?.uid, onlineDoc?.code, onlineDoc?.memberUids, screen]);

  // Sync audio master volume slider for both sound effects and live friend voice
  useEffect(() => {
    sound.setVolume(voiceSettings.outputVolume);
    voiceRoomManager.setOutputVolume(voiceSettings.outputVolume);
  }, [voiceSettings.outputVolume]);

  // Subscribe to public Firestore lobbies only when authenticated & verified
  useEffect(() => {
    if (!isVerifiedOnlineUser) {
      setOnlineDocs([]);
      return;
    }
    const unsub = subscribePublicLobbies(
      (docs) => setOnlineDocs(docs),
      (err) => console.warn('Public lobbies listener error:', err)
    );
    return () => unsub();
  }, [isVerifiedOnlineUser]);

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

  // Auto-transition non-host players from room lounge to game board once host starts
  useEffect(() => {
    if (screen === 'room' && onlineDoc?.status === 'playing') {
      setBoardPreset('fresh');
      setScreen('board');
    }
  }, [screen, onlineDoc?.status]);

  const onlineLobbies = useMemo(
    () => onlineDocs.map((d) => onlineDocToLobbyTable(d)),
    [onlineDocs]
  );

  const isHost = !onlineDoc || (!!user && onlineDoc.hostUid === user.uid);

  const handleEnsureMicLive = useCallback(async (): Promise<MicStatus> => {
    voiceRoomManager.unlockAudio();
    if (voiceEngine.getStatus() === 'live') return 'live';
    return await voiceEngine.start(voiceSettings);
  }, [voiceSettings]);

  const handleToggleLiveMic = async () => {
    sound.click(true);
    voiceRoomManager.unlockAudio();
    if (micStatus === 'idle' || micStatus === 'denied') {
      await voiceEngine.start(voiceSettings);
    } else {
      voiceEngine.stop();
    }
  };

  const handleTogglePeerMute = useCallback(
    (seat: SeatColor, muted: boolean) => {
      const remoteUid = onlineDoc?.seats?.[seat]?.uid;
      if (remoteUid && remoteUid !== user?.uid) {
        voiceRoomManager.setPeerMuted(remoteUid, muted);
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

  const leaveOnlineRoom = useCallback(() => {
    setActiveOnlineCode(null);
    setOnlineDoc(null);
    setMySeat('blue');
  }, []);

  const navigate = (next: Screen) => {
    sound.click();
    if (next === 'home' || next === 'lobbies') {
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
    isPublic?: boolean;
  }) => {
    sound.click(true);
    setJoinError('');
    const code = generateRoomCode();
    const count = options?.playerCount ?? preferredCount;
    const mode = options?.mode ?? 'classic';
    const voice = options?.voiceMode ?? preferredVoice;
    const difficulty = options?.difficulty ?? preferredDifficulty;
    const isPublic = options?.isPublic ?? true;

    if (isVerifiedOnlineUser && profile) {
      const roomName =
        options?.name ??
        `${profile.displayName.split(' ')[0]}'s ${count}P Table`;
      try {
        const created = await createOnlineRoom({
          code,
          name: roomName,
          mode,
          playerCount: count,
          voiceMode: voice,
          difficulty,
          isPublic,
          host: profile,
        });
        setActiveOnlineCode(created.code);
        setOnlineDoc(created);
        setMySeat('blue');
        setRoom(onlineDocToRoomConfig(created, profile.uid));
        setScreen('room');
        return;
      } catch (err) {
        console.warn('Online room creation failed, falling back to local:', err);
        setJoinError('Could not open online room — opened local table instead.');
      }
    }

    leaveOnlineRoom();
    setRoom(
      createLocalRoom(
        code,
        options?.name ?? (count === 5 ? '5P Voice Table' : 'Voice Table'),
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
      setJoinError('');
      const extracted = extractRoomCode(rawCode);
      if (!extracted) {
        setJoinError('Enter a valid room code like VOX-842 or paste an invite link.');
        return;
      }
      const code = sanitizeRoomCode(extracted);

      if (isVerifiedOnlineUser && profile) {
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
          setJoinError(
            `Room ${code} wasn't found or is full. Ask the host to sign in with Google and share a live room code.`
          );
        } catch (err) {
          console.warn('Online join error:', err);
          setJoinError('Could not join room. Check the code and your internet connection.');
        }
        return;
      }

      const existing = lobbies.find((l) => l.code.toUpperCase() === code.toUpperCase());
      leaveOnlineRoom();
      if (existing) {
        clearUrlInvite();
        setRoom(
          createLocalRoom(
            existing.code,
            existing.name,
            existing.mode,
            existing.playerCount,
            existing.voiceMode,
            existing.difficulty ?? preferredDifficulty,
            true
          )
        );
        setScreen('room');
        return;
      }

      // Prompt guests entering someone else's live code to sign in with Google
      setJoinError(
        `Sign in with Google above to join live online room ${code} from anywhere in India.`
      );
    },
    [clearUrlInvite, isVerifiedOnlineUser, leaveOnlineRoom, lobbies, preferredDifficulty, profile]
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

  const handlePullUpChair = () => {
    sound.click(true);
    leaveOnlineRoom();
    setRoom(createLocalRoom('VOX-842', 'Midnight Chai Table', 'classic', 4, 'open', preferredDifficulty, true));
    setBoardPreset('midmatch');
    setScreen('board');
  };

  const handleQuickPlayOffline = (mode: GameMode, count: PlayerCount, label: string) => {
    sound.click(true);
    leaveOnlineRoom();
    setRoom(createLocalRoom(generateRoomCode(), label, mode, count, 'open', preferredDifficulty, true));
    setBoardPreset('fresh');
    setScreen('board');
  };

  const handleSelectModeFromHome = (mode: GameMode, count?: PlayerCount) => {
    sound.click();
    if (count === 5) {
      setLobbyInitialFilter('5p');
    } else if (mode === 'quick') {
      setLobbyInitialFilter('quick');
    } else {
      setLobbyInitialFilter('all');
    }
    setScreen('lobbies');
  };

  const handleJoinLobby = async (lobby: LobbyTable) => {
    sound.click(true);
    if (lobby.id.startsWith('online-')) {
      await handleJoinByCode(lobby.code);
      return;
    }
    leaveOnlineRoom();
    setRoom(
      createLocalRoom(
        lobby.code,
        lobby.name,
        lobby.mode,
        lobby.playerCount,
        lobby.voiceMode,
        lobby.difficulty ?? preferredDifficulty,
        true
      )
    );
    setBoardPreset(lobby.code === 'VOX-842' ? 'midmatch' : 'fresh');
    setScreen('board');
  };

  const handleCreateLobby = async (
    name: string,
    mode: GameMode,
    voiceMode: VoiceMode,
    playerCount: PlayerCount,
    difficulty: GameDifficulty,
    isPublic: boolean
  ) => {
    handleDifficultySelect(difficulty);
    if (isVerifiedOnlineUser && profile) {
      await handleCreateRoom({ name, mode, voiceMode, playerCount, difficulty, isPublic });
      return;
    }
    sound.click(true);
    const code = generateRoomCode();
    const newLobby: LobbyTable = {
      id: `lobby-${Date.now()}`,
      code,
      name,
      hostHandle: profile?.handle || '@guest',
      mode,
      modeLabel: `${playerCount}P ${MODE_LABELS[mode].title}`,
      playerCount,
      voiceMode,
      difficulty,
      turnSeconds: DIFFICULTY_META[difficulty].turnSeconds,
      filledSeats: ['blue'],
      description: `Instant table · ${playerCount} players · ${DIFFICULTY_META[difficulty].label}`,
    };
    setLobbies((prev) => [newLobby, ...prev]);
    leaveOnlineRoom();
    setRoom(createLocalRoom(code, name, mode, playerCount, voiceMode, difficulty, false));
    setScreen('room');
  };

  const handleAddBotOnline = async (seat: SeatColor) => {
    if (!onlineDoc || !isHost) return;
    sound.click(true);
    await addBotToOnlineRoom(onlineDoc, seat).catch((err) =>
      console.warn('Could not add bot:', err)
    );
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
    setRoom((prev) => ({
      ...prev,
      difficulty: next,
      turnSeconds: DIFFICULTY_META[next].turnSeconds,
    }));
    if (onlineDoc && isHost) {
      await updateOnlineDifficulty(onlineDoc.code, next).catch((err) =>
        console.warn('Could not update match difficulty:', err)
      );
    }
  };

  const handleStartFromRoom = async () => {
    sound.click(true);
    if (onlineDoc && activeOnlineCode) {
      await startOnlineMatch(onlineDoc).catch((err) =>
        console.warn('Could not start online match:', err)
      );
      setBoardPreset('fresh');
      setScreen('board');
      return;
    }
    setBoardPreset(room.code === 'VOX-842' && room.playerCount === 4 ? 'midmatch' : 'fresh');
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
      pushOnlineMove(activeOnlineCode, nextState, moveMeta).catch((err) =>
        console.warn('Could not sync move:', err)
      );
    },
    [activeOnlineCode]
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
      isPublic: onlineDoc?.isPublic ?? true,
    });
  };

  if (screen === 'board') {
    return (
      <GameBoardScreen
        key={`${onlineDoc ? `online-${onlineDoc.code}` : `local-${room.code}`}-${room.mode}-${room.playerCount}-${boardPreset}`}
        room={room}
        initialPreset={boardPreset}
        voiceSettings={voiceSettings}
        micStatus={micStatus}
        micLevel={micLevel}
        voiceSnap={voiceSnap}
        onlineDoc={onlineDoc}
        mySeat={onlineDoc ? mySeat : 'blue'}
        isHost={isHost}
        onVoiceSettingsChange={handleVoiceSettingsChange}
        onToggleLiveMic={handleToggleLiveMic}
        onEnsureMicLive={handleEnsureMicLive}
        onTogglePeerMute={handleTogglePeerMute}
        onUpdateRoom={setRoom}
        onPushOnlineMove={handlePushOnlineMove}
        onPlayAgainNewRoom={handlePlayAgainNewRoom}
        onRecordOutcome={handleRecordOutcome}
        onChangeDifficulty={(next) => {
          handleChangeDifficultyLive(next).catch(() => {});
        }}
        onLeave={() => navigate('home')}
        onBackToRoom={() => navigate(onlineDoc ? 'home' : 'room')}
      />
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
          liveOnlineRoomsCount={onlineLobbies.length}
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
          onCreateRoom={(opts) => handleCreateRoom(opts)}
          onJoinByCode={(code) => {
            handleJoinByCode(code).catch(() => {});
          }}
          onPullUpChair={handlePullUpChair}
          onQuickPlayOffline={handleQuickPlayOffline}
          onSelectMode={handleSelectModeFromHome}
          onOpenLobbies={() => {
            setLobbyInitialFilter('all');
            navigate('lobbies');
          }}
        />
      )}

      {screen === 'lobbies' && (
        <LobbiesScreen
          key={lobbyInitialFilter}
          lobbies={lobbies}
          onlineLobbies={onlineLobbies}
          isOnlineSignedIn={isVerifiedOnlineUser}
          initialFilter={lobbyInitialFilter}
          onJoinLobby={(lobby) => {
            handleJoinLobby(lobby).catch(() => {});
          }}
          onCreateLobby={(name, mode, voice, count, difficulty, isPublic) => {
            handleCreateLobby(name, mode, voice, count, difficulty, isPublic).catch(() => {});
          }}
        />
      )}

      {screen === 'room' && (
        <RoomScreen
          room={room}
          voiceSettings={voiceSettings}
          micStatus={micStatus}
          micLevel={micLevel}
          voiceSnap={voiceSnap}
          isOnline={!!onlineDoc}
          isHost={isHost}
          mySeat={onlineDoc ? mySeat : 'blue'}
          onlineMembersCount={onlineDoc?.memberUids.length ?? 1}
          onVoiceSettingsChange={handleVoiceSettingsChange}
          onToggleLiveMic={handleToggleLiveMic}
          onTogglePeerMute={handleTogglePeerMute}
          onUpdateRoom={setRoom}
          onAddBotOnline={(seat) => {
            handleAddBotOnline(seat).catch(() => {});
          }}
          onUpdateOnlineConfig={(patch) => {
            handleUpdateOnlineConfig(patch).catch(() => {});
          }}
          onStartGame={() => {
            handleStartFromRoom().catch(() => {});
          }}
        />
      )}
    </AppShell>
  );
}
