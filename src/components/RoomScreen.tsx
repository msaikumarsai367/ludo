import { useState } from 'react';
import {
  AudioLines,
  Check,
  Copy,
  MessageSquare,
  MicOff,
  Play,
  Plus,
  SlidersHorizontal,
  UserPlus,
  Volume2,
} from 'lucide-react';
import {
  DIFFICULTY_META,
  DIFFICULTY_ORDER,
  formatTurnSeconds,
  MODE_LABELS,
  SEAT_META,
  TURN_TIME_OPTIONS,
} from '../data/assets';
import type { RoomChatMessage } from '../game/roomChatService';
import type { MicStatus } from '../game/voiceEngine';
import { voiceRoomManager, type VoiceRoomSnapshot } from '../game/voiceRoomManager';
import type {
  GameDifficulty,
  GameMode,
  PlayerCount,
  PlayerSeat,
  RoomConfig,
  SeatColor,
  VoiceMode,
  VoiceSettings,
} from '../game/types';
import { buildWhatsAppHref, copyTextSafe } from '../utils/invite';
import { Avatar } from './Avatar';
import { GameChatSheet } from './GameChatSheet';
import { InviteShareSheet, WhatsAppIcon } from './InviteShareSheet';
import { VoiceClaritySheet } from './VoiceClaritySheet';

interface RoomScreenProps {
  room: RoomConfig;
  voiceSettings: VoiceSettings;
  micStatus: MicStatus;
  micLevel: number;
  micError?: string;
  voiceSnap?: VoiceRoomSnapshot;
  isOnline?: boolean;
  isHost?: boolean;
  mySeat?: SeatColor;
  myUid?: string;
  onlineSeatUids?: Partial<Record<SeatColor, string>>;
  onlineMembersCount?: number;
  chatMessages?: RoomChatMessage[];
  unreadChatCount?: number;
  onChatOpenChange?: (open: boolean) => void;
  onSendChatMessage?: (text: string) => Promise<void> | void;
  onVoiceSettingsChange: (next: VoiceSettings) => void;
  onToggleLiveMic: () => void;
  onTogglePeerMute?: (seat: SeatColor, muted: boolean) => void;
  onUpdateRoom: (updater: (prev: RoomConfig) => RoomConfig) => void;
  onAddBotOnline?: (seat: SeatColor) => void;
  onUpdateOnlineConfig?: (patch: {
    playerCount?: PlayerCount;
    voiceMode?: VoiceMode;
    mode?: GameMode;
    difficulty?: GameDifficulty;
    turnSeconds?: number;
  }) => void;
  onStartGame: () => void;
}

export function RoomScreen({
  room,
  voiceSettings,
  micStatus,
  micLevel,
  micError = '',
  voiceSnap,
  isOnline = false,
  isHost = true,
  mySeat = 'blue',
  myUid,
  onlineSeatUids,
  onlineMembersCount = 1,
  chatMessages = [],
  unreadChatCount = 0,
  onChatOpenChange,
  onSendChatMessage,
  onVoiceSettingsChange,
  onToggleLiveMic,
  onTogglePeerMute,
  onUpdateRoom,
  onUpdateOnlineConfig,
  onStartGame,
}: RoomScreenProps) {
  const [copied, setCopied] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showVoiceSheet, setShowVoiceSheet] = useState(false);
  const [showChatSheet, setShowChatSheet] = useState(false);

  const toggleChat = (next: boolean) => {
    setShowChatSheet(next);
    onChatOpenChange?.(next);
  };

  const visibleSeats = room.seats.slice(0, room.playerCount);
  const filledCount = visibleSeats.filter((s) => !s.isEmpty).length;
  const canEditConfig = !isOnline || isHost;
  const hostSeat = visibleSeats.find((s) => s.isHost);
  const invitePayload = {
    code: room.code,
    roomName: room.name,
    playerCount: room.playerCount,
    modeTitle: MODE_LABELS[room.mode].title,
    hostHandle: hostSeat?.handle,
  };
  const whatsappHref = buildWhatsAppHref(invitePayload);

  const handleCopyCode = async () => {
    await copyTextSafe(room.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleSeatMute = (seatColor: SeatColor) => {
    const target = room.seats.find((s) => s.seat === seatColor);
    const nextMuted = target ? !target.isMuted : false;
    onTogglePeerMute?.(seatColor, nextMuted);
    onUpdateRoom((prev) => ({
      ...prev,
      seats: prev.seats.map((s) =>
        s.seat === seatColor && !s.isEmpty
          ? { ...s, isMuted: nextMuted, isSpeaking: !nextMuted }
          : s
      ),
    }));
  };

  const handleFillOpenSeat = (seatColor: SeatColor) => {
    if (isOnline) {
      setShowInviteModal(true);
      return;
    }
    onUpdateRoom((prev) => ({
      ...prev,
      seats: prev.seats.map((s) =>
        s.seat === seatColor
          ? { ...s, isEmpty: false, isReady: true, isMuted: false, isSpeaking: true, isBot: true }
          : s
      ),
    }));
  };

  const handlePlayerCount = (playerCount: PlayerCount) => {
    if (!canEditConfig) return;
    const nextMode = playerCount === 5 && room.mode === '2v2' ? 'classic' : room.mode;
    if (isOnline && onUpdateOnlineConfig) {
      onUpdateOnlineConfig({ playerCount, mode: nextMode, turnSeconds: MODE_LABELS[nextMode].turnSeconds });
      return;
    }
    onUpdateRoom((prev) => ({
      ...prev,
      playerCount,
      mode: playerCount === 5 && prev.mode === '2v2' ? 'classic' : prev.mode,
    }));
  };

  const handleVoiceMode = (voiceMode: VoiceMode) => {
    if (!canEditConfig) return;
    if (isOnline && onUpdateOnlineConfig) {
      onUpdateOnlineConfig({ voiceMode });
      return;
    }
    onUpdateRoom((prev) => ({ ...prev, voiceMode }));
  };

  const handleGameMode = (mode: GameMode) => {
    if (!canEditConfig) return;
    if (isOnline && onUpdateOnlineConfig) {
      onUpdateOnlineConfig({ mode, turnSeconds: DIFFICULTY_META[room.difficulty].turnSeconds });
      return;
    }
    onUpdateRoom((prev) => ({
      ...prev,
      mode,
      turnSeconds: DIFFICULTY_META[prev.difficulty].turnSeconds,
    }));
  };

  const handleDifficulty = (difficulty: GameDifficulty) => {
    if (!canEditConfig) return;
    if (isOnline && onUpdateOnlineConfig) {
      onUpdateOnlineConfig({ difficulty, turnSeconds: DIFFICULTY_META[difficulty].turnSeconds });
      return;
    }
    onUpdateRoom((prev) => ({
      ...prev,
      difficulty,
      turnSeconds: DIFFICULTY_META[difficulty].turnSeconds,
    }));
  };

  const handleTurnSeconds = (turnSeconds: number) => {
    if (!canEditConfig) return;
    if (isOnline && onUpdateOnlineConfig) {
      onUpdateOnlineConfig({ turnSeconds });
      return;
    }
    onUpdateRoom((prev) => ({ ...prev, turnSeconds }));
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg md:gap-gutter-xl items-start">
      {/* Left Column: Room Header & Seats */}
      <div className="md:col-span-8 flex flex-col gap-gutter-lg">
        {/* Room Header & Share Code */}
        <section className="p-gutter-lg md:p-6 rounded-xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col gap-gutter-md">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {isOnline
                  ? `Online Voice Room · ${room.playerCount}P · ${onlineMembersCount} signed in`
                  : `Private Voice Lounge · ${room.playerCount}P`}
              </span>
              <h1 className="font-display text-headline-lg md:text-display-lg-mobile text-light-on-surface truncate">
                {room.name}
              </h1>
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy room code"
              className="shrink-0 min-h-[38px] inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-DEFAULT bg-seat-blue-tint text-light-primary border-[1.5px] border-seat-blue hover:brightness-95 transition cursor-pointer"
            >
              <span className="font-mono text-mono-md tabular-nums">
                {copied ? 'Copied!' : room.code}
              </span>
              {copied ? (
                <Check className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant flex-wrap">
            <span className="font-body text-body-md text-light-on-surface-variant">
              {room.playerCount}P {MODE_LABELS[room.mode].title} ·{' '}
              {DIFFICULTY_META[room.difficulty].label} ·{' '}
              {voiceSettings.clarity === 'hd' ? '48 kHz HD Voice' : 'Standard Voice'}
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 min-h-[36px] inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full bg-[#1FAF54] text-white border-[1.5px] border-[#168A41] shadow-[0_2px_0_0_rgba(22,138,65,0.35)] hover:brightness-105 active:translate-y-[1px] active:shadow-none transition-transform cursor-pointer"
              >
                <WhatsAppIcon className="w-4 h-4 shrink-0" />
                <span className="font-label text-label-sm">WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => toggleChat(true)}
                className="relative shrink-0 min-h-[36px] inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-seat-blue-tint text-light-primary border-[1.5px] border-seat-blue hover:brightness-95 transition cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="font-label text-label-sm">Chat</span>
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-seat-red text-white font-mono text-[10px] font-bold flex items-center justify-center leading-none">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowVoiceSheet(true)}
                className="shrink-0 min-h-[36px] inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-voice-live-tint text-voice-live border-[1.5px] border-voice-live hover:brightness-95 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="font-label text-label-sm">Voice Clarity</span>
              </button>
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className="shrink-0 min-h-[36px] inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-light-surface-container-low text-light-on-surface border-[1.5px] border-light-outline-variant hover:bg-light-surface-container transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-sm">Invite</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4 or 5 Seat Voice Lounge Grid */}
        <section className="flex flex-col gap-gutter-sm" aria-labelledby="seats-heading">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 id="seats-heading" className="font-title text-title-md text-light-on-surface">
              Table Seats ({filledCount}/{room.playerCount})
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              {isOnline && voiceSnap?.audioBlocked && (
                <button
                  type="button"
                  onClick={() => onToggleLiveMic()}
                  className="font-label text-label-sm px-3 py-1 rounded-full bg-voice-live text-white border border-voice-live animate-pulse cursor-pointer"
                >
                  Tap to Hear Room
                </button>
              )}
              {isOnline &&
                voiceSnap &&
                voiceSnap.totalRemotePeers > 0 &&
                voiceSnap.connectedPeerUids.length < voiceSnap.totalRemotePeers && (
                  <button
                    type="button"
                    onClick={() => voiceRoomManager.reconnectAll()}
                    className="font-label text-label-sm px-3 py-1 rounded-full bg-seat-amber text-white border border-seat-amber cursor-pointer"
                  >
                    Reconnect Voice
                  </button>
                )}
              <button
                type="button"
                onClick={onToggleLiveMic}
                className={`font-label text-label-sm flex items-center gap-gutter-xs px-3 py-1 rounded-full border cursor-pointer ${
                  micStatus === 'live'
                    ? 'bg-voice-live-tint text-voice-live border-voice-live'
                    : micStatus === 'denied' || micStatus === 'fallback'
                    ? 'bg-seat-red-tint text-seat-red border-seat-red'
                    : 'bg-seat-blue-tint text-light-primary border-seat-blue'
                }`}
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                {micStatus === 'denied' || micStatus === 'fallback'
                  ? 'Retry Mic'
                  : micStatus === 'live'
                  ? voiceSnap && voiceSnap.connectedPeerUids.length > 0
                    ? `Voice live (${voiceSnap.connectedPeerUids.length})`
                    : voiceSnap && voiceSnap.totalRemotePeers > 0
                    ? 'Connecting voice...'
                    : 'Mic ON · Ready'
                  : 'Tap to enable mic'}
              </button>
            </div>
          </div>

          {(micError || (isOnline && voiceSnap?.error)) && (
            <div className="px-3 py-2 rounded-lg bg-seat-red-tint/80 border border-seat-red/50 text-seat-red font-body text-[12px] flex items-center justify-between gap-2">
              <span>{micError || voiceSnap?.error}</span>
              <button
                type="button"
                onClick={() => {
                  onToggleLiveMic();
                }}
                className="shrink-0 px-2.5 py-1 rounded-full bg-seat-red text-white font-label text-[11px] cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          <div
            className={`grid grid-cols-2 sm:grid-cols-3 ${
              room.playerCount === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
            } gap-gutter-md items-stretch`}
          >
            {visibleSeats.map((seat: PlayerSeat) => {
              const meta = SEAT_META[seat.seat];

              if (seat.isEmpty) {
                return (
                  <button
                    key={seat.seat}
                    type="button"
                    disabled={!isOnline && !canEditConfig}
                    onClick={() => handleFillOpenSeat(seat.seat)}
                    className={`h-full min-h-[146px] p-gutter-md rounded-lg bg-light-surface-container-low border-[1.5px] border-dashed border-light-outline-variant transition-colors flex flex-col items-center justify-center text-center gap-gutter-sm ${
                      isOnline || canEditConfig
                        ? 'hover:bg-light-surface-container hover:border-seat-amber cursor-pointer'
                        : 'opacity-80 cursor-default'
                    }`}
                  >
                    <span className={`w-14 h-14 rounded-full ${meta.tintClass} ${meta.textClass} flex items-center justify-center border-[1.5px] ${meta.borderClass}`}>
                      <Plus className="w-6 h-6" aria-hidden="true" />
                    </span>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-label-lg text-light-on-surface">Open Seat</span>
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {isOnline ? 'Invite friend (skipped if empty)' : `Tap to add ${seat.name} bot`}
                      </span>
                    </div>
                  </button>
                );
              }

              const remoteUid = onlineSeatUids?.[seat.seat];
              const isPeerLive =
                isOnline &&
                (seat.seat === mySeat
                  ? micStatus === 'live'
                  : !!remoteUid && !!voiceSnap?.connectedPeerUids.includes(remoteUid));
              const isPeerSpeaking =
                isOnline &&
                (seat.seat === mySeat
                  ? micStatus === 'live' && micLevel > 0.1
                  : !!remoteUid && !!voiceSnap?.speakingPeerUids.includes(remoteUid) && !seat.isMuted);
              const roleLabel =
                isOnline && seat.seat === mySeat
                  ? `You · ${micStatus === 'live' ? 'Mic ON' : 'Mic Off'}`
                  : isPeerSpeaking
                  ? `${seat.isHost ? 'Host · ' : ''}Speaking`
                  : isPeerLive
                  ? `${seat.isHost ? 'Host · ' : ''}Voice Live`
                  : seat.isHost
                  ? `Host · ${meta.label}`
                  : seat.isMuted
                  ? `Muted · ${meta.label}`
                  : `Ready · ${meta.label}`;

              return (
                <button
                  key={seat.seat}
                  type="button"
                  onClick={() => handleToggleSeatMute(seat.seat)}
                  title={seat.isMuted ? 'Unmute seat' : 'Mute seat'}
                  className={`h-full min-h-[146px] p-gutter-md rounded-lg bg-light-surface-container-lowest shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col items-center justify-center text-center gap-gutter-sm transition-transform active:scale-[0.98] cursor-pointer ${
                    isPeerSpeaking
                      ? 'border-2 border-voice-live ring-2 ring-voice-live/30'
                      : seat.isMuted
                      ? 'border-[1.5px] border-light-outline-variant'
                      : `border-2 ${meta.borderClass}`
                  }`}
                >
                  <div className="relative">
                    <Avatar
                      src={seat.avatarUrl}
                      alt={seat.name}
                      seat={seat.seat}
                      sizeClass="w-14 h-14"
                      ringWidth="border-2"
                    />
                    <span
                      aria-label={seat.isMuted ? 'Muted' : isPeerSpeaking ? 'Speaking' : 'Voice ready'}
                      className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center border-2 border-light-surface-container-lowest ${
                        seat.isMuted || (isOnline && !isPeerLive && !isPeerSpeaking)
                          ? 'bg-light-surface-container-high text-light-on-surface-variant'
                          : 'bg-voice-live text-light-on-primary'
                      }`}
                    >
                      {seat.isMuted || (isOnline && !isPeerLive && !isPeerSpeaking) ? (
                        <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <AudioLines className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-lg text-light-on-surface truncate max-w-full">
                      {seat.handle}
                    </span>
                    <span className={`font-label text-label-sm ${isPeerLive || isPeerSpeaking ? 'text-voice-live' : meta.textClass}`}>
                      {roleLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right Column: Players Count, Voice Mode, Rules & Launch CTA */}
      <aside className="md:col-span-4 flex flex-col gap-gutter-md">
        <section className="p-gutter-lg rounded-xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col gap-gutter-md">
          {!canEditConfig && (
            <p className="font-label text-label-sm text-light-primary bg-seat-blue-tint px-gutter-md py-2 rounded-lg text-center">
              Host controls table settings
            </p>
          )}

          {/* Player Count Toggle */}
          <div className={`flex flex-col gap-gutter-xs ${!canEditConfig ? 'opacity-70' : ''}`}>
            <span className="font-label text-label-lg text-light-on-surface">Table Members</span>
            <div className="grid grid-cols-2 p-1 rounded-full bg-light-surface-container border border-light-outline-variant">
              <button
                type="button"
                disabled={!canEditConfig}
                aria-pressed={room.playerCount === 4}
                onClick={() => handlePlayerCount(4)}
                className={`min-h-[38px] px-gutter-md py-1 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
                  canEditConfig ? 'cursor-pointer' : 'cursor-default'
                } ${
                  room.playerCount === 4
                    ? 'bg-light-primary text-white'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                4 Players (4P)
              </button>
              <button
                type="button"
                disabled={!canEditConfig}
                aria-pressed={room.playerCount === 5}
                onClick={() => handlePlayerCount(5)}
                className={`min-h-[38px] px-gutter-md py-1 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
                  canEditConfig ? 'cursor-pointer' : 'cursor-default'
                } ${
                  room.playerCount === 5
                    ? 'bg-seat-purple text-white'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                5 Players (5P)
              </button>
            </div>
          </div>

          <div className={`flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant ${!canEditConfig ? 'opacity-70' : ''}`}>
            <span className="font-label text-label-sm text-light-on-surface-variant">Table Voice Mode</span>
            <div className="grid grid-cols-2 p-1 rounded-full bg-light-surface-container border border-light-outline-variant">
              <button
                type="button"
                disabled={!canEditConfig}
                aria-pressed={room.voiceMode === 'open'}
                onClick={() => handleVoiceMode('open')}
                className={`min-h-[36px] px-gutter-md py-1 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
                  canEditConfig ? 'cursor-pointer' : 'cursor-default'
                } ${
                  room.voiceMode === 'open'
                    ? 'bg-voice-live text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Open Mic
              </button>
              <button
                type="button"
                disabled={!canEditConfig}
                aria-pressed={room.voiceMode === 'ptt'}
                onClick={() => handleVoiceMode('ptt')}
                className={`min-h-[36px] px-gutter-md py-1 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
                  canEditConfig ? 'cursor-pointer' : 'cursor-default'
                } ${
                  room.voiceMode === 'ptt'
                    ? 'bg-voice-live text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Push-to-Talk
              </button>
            </div>
          </div>

          <div className={`flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant ${!canEditConfig ? 'opacity-70' : ''}`}>
            <span className="font-label text-label-sm text-light-on-surface-variant">Rule Preset</span>
            <div
              className={`grid ${room.playerCount === 4 ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5`}
            >
              {(['classic', ...(room.playerCount === 4 ? ['2v2'] : []), 'quick'] as GameMode[]).map(
                (m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!canEditConfig}
                    aria-pressed={room.mode === m}
                    onClick={() => handleGameMode(m)}
                    className={`min-h-[36px] px-2 rounded-DEFAULT font-label text-label-sm border-[1.5px] transition-colors whitespace-nowrap ${
                      canEditConfig ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      room.mode === m
                        ? 'bg-seat-blue-tint text-light-primary border-seat-blue'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border-transparent hover:border-light-outline-variant'
                    }`}
                  >
                    {m === 'classic' ? 'Classic' : m === '2v2' ? '2v2' : 'Quick'}
                  </button>
                )
              )}
            </div>
          </div>

          <div className={`flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant ${!canEditConfig ? 'opacity-70' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">Difficulty</span>
              <span className="font-body text-[11px] text-light-on-surface-variant">
                {DIFFICULTY_META[room.difficulty].shortHint}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-light-surface-container border border-light-outline-variant">
              {DIFFICULTY_ORDER.map((level) => {
                const meta = DIFFICULTY_META[level];
                const active = room.difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    disabled={!canEditConfig}
                    aria-pressed={active}
                    onClick={() => handleDifficulty(level)}
                    className={`min-h-[36px] px-2 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
                      canEditConfig ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      active
                        ? meta.activeClass
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant ${!canEditConfig ? 'opacity-70' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">Dice Turn Time</span>
              <span className="font-mono text-[11px] text-light-primary font-semibold tabular-nums">
                {formatTurnSeconds(room.turnSeconds)}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-light-surface-container border border-light-outline-variant">
              {TURN_TIME_OPTIONS.map((sec) => {
                const active = room.turnSeconds === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={!canEditConfig}
                    aria-pressed={active}
                    onClick={() => handleTurnSeconds(sec)}
                    className={`min-h-[34px] px-1 rounded-full font-mono text-[12px] font-semibold transition-colors whitespace-nowrap ${
                      canEditConfig ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      active
                        ? 'bg-light-primary text-white shadow-[0_1px_0_0_rgba(0,0,0,0.2)]'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {formatTurnSeconds(sec)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={onStartGame}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[2px] active:shadow-none transition-transform cursor-pointer"
            >
              <Play className="w-5 h-5 fill-current" aria-hidden="true" />
              <span className="font-label text-label-lg">
                {isOnline
                  ? filledCount <= 1
                    ? 'Start (1 Player)'
                    : `Start Game (${filledCount} Ready)`
                  : filledCount <= 1
                  ? 'Start Now (vs Bots)'
                  : `Start Game (${filledCount} Ready)`}
              </span>
            </button>
            {filledCount < room.playerCount && (
              <p className="font-body text-[12px] text-light-on-surface-variant text-center">
                {isOnline
                  ? 'Empty seats are skipped (no bots). Absent players get 5 lives.'
                  : 'Empty seats fill with bots automatically'}
              </p>
            )}
          </div>
        </section>
      </aside>

      {/* WhatsApp & Link Invite Sheet */}
      <InviteShareSheet
        open={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        payload={invitePayload}
        isOnline={isOnline}
        onFillOpenSeat={
          canEditConfig && visibleSeats.some((s) => s.isEmpty)
            ? () => {
                const empty = visibleSeats.find((s) => s.isEmpty);
                if (empty) handleFillOpenSeat(empty.seat);
              }
            : undefined
        }
        openSeatName={visibleSeats.find((s) => s.isEmpty)?.name}
      />

      {/* HD Voice Clarity Settings Sheet */}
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
        seats={visibleSeats}
        onToggleSeatMute={handleToggleSeatMute}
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
    </div>
  );
}
