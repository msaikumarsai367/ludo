import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  Copy,
  Globe,
  Hand,
  Mic,
  PhoneCall,
  Pointer,
  Swords,
  Timer,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { ASSETS, DIFFICULTY_META, DIFFICULTY_ORDER } from '../data/assets';
import type { FriendEntry } from '../game/friendsService';
import type { GameDifficulty, GameMode, PlayerCount, VoiceMode } from '../game/types';
import { copyTextSafe, extractRoomCode } from '../utils/invite';
import { useAuth } from './AuthContext';
import { Avatar } from './Avatar';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeScreenProps {
  voiceMode: VoiceMode;
  playerCount: PlayerCount;
  difficulty: GameDifficulty;
  friends: FriendEntry[];
  joinError?: string;
  invitedCode?: string | null;
  onDismissInvite?: () => void;
  onVoiceModeChange: (mode: VoiceMode) => void;
  onPlayerCountChange: (count: PlayerCount) => void;
  onDifficultyChange: (difficulty: GameDifficulty) => void;
  onCreateRoom: (options?: {
    name?: string;
    mode?: GameMode;
    voiceMode?: VoiceMode;
    playerCount?: PlayerCount;
    difficulty?: GameDifficulty;
  }) => void;
  onJoinByCode: (code: string) => void;
  onQuickPlayOffline?: (mode: GameMode, count: PlayerCount, label: string) => void;
  onOpenFriends: () => void;
  onInviteFriend: (friend: FriendEntry) => void;
}

type LobbyChoice = '4p' | '2v2' | '5p';
type FriendsTab = 'create' | 'join';

function MiniBoard4P() {
  return (
    <svg viewBox="0 0 40 40" className="w-11 h-11 rounded-md shadow-inner" aria-hidden="true">
      <rect width="40" height="40" rx="5" fill="#F8FAFC" />
      <rect x="2" y="2" width="15" height="15" rx="2" fill="#DC2626" />
      <rect x="23" y="2" width="15" height="15" rx="2" fill="#16A34A" />
      <rect x="2" y="23" width="15" height="15" rx="2" fill="#1D4ED8" />
      <rect x="23" y="23" width="15" height="15" rx="2" fill="#EAB308" />
      <rect x="5" y="5" width="9" height="9" rx="1.5" fill="#FFFFFF" opacity="0.92" />
      <rect x="26" y="5" width="9" height="9" rx="1.5" fill="#FFFFFF" opacity="0.92" />
      <rect x="5" y="26" width="9" height="9" rx="1.5" fill="#FFFFFF" opacity="0.92" />
      <rect x="26" y="26" width="9" height="9" rx="1.5" fill="#FFFFFF" opacity="0.92" />
      <polygon points="20,20 16,16 24,16" fill="#16A34A" />
      <polygon points="20,20 24,16 24,24" fill="#EAB308" />
      <polygon points="20,20 24,24 16,24" fill="#1D4ED8" />
      <polygon points="20,20 16,24 16,16" fill="#DC2626" />
    </svg>
  );
}

function MiniBoardTeamUp() {
  return (
    <svg viewBox="0 0 40 40" className="w-11 h-11 rounded-md shadow-inner" aria-hidden="true">
      <rect width="40" height="40" rx="5" fill="#F8FAFC" />
      <rect x="2" y="2" width="15" height="15" rx="2" fill="#DC2626" />
      <rect x="23" y="2" width="15" height="15" rx="2" fill="#1D4ED8" />
      <rect x="2" y="23" width="15" height="15" rx="2" fill="#1D4ED8" />
      <rect x="23" y="23" width="15" height="15" rx="2" fill="#DC2626" />
      <text x="9.5" y="13" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="800">B</text>
      <text x="30.5" y="13" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="800">A</text>
      <text x="9.5" y="34" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="800">A</text>
      <text x="30.5" y="34" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="800">B</text>
      <rect x="13" y="15" width="14" height="10" rx="3" fill="#0F172A" />
      <text x="20" y="22.5" textAnchor="middle" fill="#FACC15" fontSize="6.5" fontWeight="900">VS</text>
    </svg>
  );
}

function MiniBoard5P() {
  return (
    <svg viewBox="0 0 40 40" className="w-11 h-11 rounded-md shadow-inner" aria-hidden="true">
      <rect width="40" height="40" rx="5" fill="#0F172A" />
      <polygon points="20,3 36,15 30,35 10,35 4,15" fill="#F8FAFC" stroke="#FACC15" strokeWidth="1.5" />
      <polygon points="20,20 20,4 35,15" fill="#DC2626" opacity="0.9" />
      <polygon points="20,20 35,15 29,34" fill="#16A34A" opacity="0.9" />
      <polygon points="20,20 29,34 11,34" fill="#EAB308" opacity="0.92" />
      <polygon points="20,20 11,34 5,15" fill="#1D4ED8" opacity="0.92" />
      <polygon points="20,20 5,15 20,4" fill="#7C3AED" opacity="0.92" />
      <circle cx="20" cy="20" r="4.2" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" />
      <text x="20" y="22" textAnchor="middle" fill="#0F172A" fontSize="5.5" fontWeight="900">5</text>
    </svg>
  );
}

function LudoHeroEmblem() {
  return (
    <div className="relative flex items-center justify-center gap-3 py-1 select-none" aria-hidden="true">
      <div className="flex flex-col items-center -rotate-6">
        <span className="w-6 h-6 rounded-full bg-gradient-to-b from-red-400 to-red-700 border-2 border-white shadow-[0_3px_0_rgba(0,0,0,0.35)]" />
        <span className="w-8 h-5 -mt-1.5 rounded-t-full rounded-b-md bg-gradient-to-b from-red-500 to-red-800 border-2 border-white shadow-[0_4px_6px_rgba(0,0,0,0.35)]" />
      </div>

      <div className="relative px-4 py-2 rounded-2xl bg-gradient-to-b from-[#1E4BB8] to-[#082268] border-2 border-[#F5B82E] shadow-[0_5px_0_#04133D,0_10px_20px_rgba(0,0,0,0.35)] flex items-center gap-2.5">
        <div className="grid grid-cols-4 gap-1">
          <span className="w-7 h-7 rounded-full bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] border-2 border-white text-white font-display font-black text-sm flex items-center justify-center shadow-sm">
            L
          </span>
          <span className="w-7 h-7 rounded-full bg-gradient-to-b from-[#EF4444] to-[#B91C1C] border-2 border-white text-white font-display font-black text-sm flex items-center justify-center shadow-sm">
            U
          </span>
          <span className="w-7 h-7 rounded-full bg-gradient-to-b from-[#22C55E] to-[#15803D] border-2 border-white text-white font-display font-black text-sm flex items-center justify-center shadow-sm">
            D
          </span>
          <span className="w-7 h-7 rounded-full bg-gradient-to-b from-[#FACC15] to-[#CA8A04] border-2 border-[#3C1C00] text-[#3C1C00] font-display font-black text-sm flex items-center justify-center shadow-sm">
            O
          </span>
        </div>
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-b from-[#34D399] to-[#059669] border-2 border-white text-white shadow-sm">
          <Mic className="w-4 h-4" strokeWidth={2.6} />
        </span>
      </div>

      <div className="flex flex-col items-center rotate-6">
        <span className="w-6 h-6 rounded-full bg-gradient-to-b from-yellow-300 to-amber-500 border-2 border-white shadow-[0_3px_0_rgba(0,0,0,0.35)]" />
        <span className="w-8 h-5 -mt-1.5 rounded-t-full rounded-b-md bg-gradient-to-b from-amber-400 to-amber-700 border-2 border-white shadow-[0_4px_6px_rgba(0,0,0,0.35)]" />
      </div>
    </div>
  );
}

export function HomeScreen({
  voiceMode,
  playerCount,
  difficulty,
  friends,
  joinError = '',
  invitedCode = null,
  onDismissInvite,
  onVoiceModeChange,
  onPlayerCountChange,
  onDifficultyChange,
  onCreateRoom,
  onJoinByCode,
  onQuickPlayOffline,
  onOpenFriends,
  onInviteFriend,
}: HomeScreenProps) {
  const { user, profile } = useAuth();
  const [roomCode, setRoomCode] = useState(invitedCode ?? '');
  const [codeError, setCodeError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [friendsTab, setFriendsTab] = useState<FriendsTab>(invitedCode ? 'join' : 'create');
  const [lobbyChoice, setLobbyChoice] = useState<LobbyChoice>(playerCount === 5 ? '5p' : '4p');
  const friendsPanelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (invitedCode) {
      setRoomCode(invitedCode);
      setFriendsTab('join');
    }
  }, [invitedCode]);

  useEffect(() => {
    if (playerCount === 5 && lobbyChoice !== '5p') {
      setLobbyChoice('5p');
    } else if (playerCount === 4 && lobbyChoice === '5p') {
      setLobbyChoice('4p');
    }
  }, [playerCount, lobbyChoice]);

  const effectiveMode: GameMode = lobbyChoice === '2v2' ? '2v2' : 'classic';
  const effectiveCount: PlayerCount = lobbyChoice === '5p' ? 5 : 4;

  const scrollToFriendsPanel = (tab: FriendsTab, choice?: LobbyChoice) => {
    setFriendsTab(tab);
    if (choice) {
      setLobbyChoice(choice);
      onPlayerCountChange(choice === '5p' ? 5 : 4);
    }
    window.requestAnimationFrame(() => {
      friendsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleSelectLobbyChoice = (choice: LobbyChoice) => {
    setLobbyChoice(choice);
    onPlayerCountChange(choice === '5p' ? 5 : 4);
  };

  const handleCreateClick = () => {
    onCreateRoom({
      playerCount: effectiveCount,
      mode: effectiveMode,
      voiceMode,
      difficulty,
    });
  };

  const handleComputerClick = () => {
    if (onQuickPlayOffline) {
      onQuickPlayOffline('classic', effectiveCount, 'vs Computer');
    }
  };

  const handlePassNPlayClick = () => {
    if (onQuickPlayOffline) {
      onQuickPlayOffline('classic', effectiveCount, 'Pass & Play');
    }
  };

  const handleCopyFriendCode = async () => {
    if (!profile?.friendCode) return;
    await copyTextSafe(profile.friendCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const extracted = extractRoomCode(roomCode);
    if (!extracted) {
      setCodeError('Enter a room code like VOX-842 or paste an invite link');
      return;
    }
    setCodeError('');
    setRoomCode(extracted);
    onJoinByCode(extracted);
  };

  const isOpenMic = voiceMode === 'open';

  return (
    <div className="flex flex-col gap-gutter-lg md:grid md:grid-cols-12 md:gap-gutter-xl md:items-start">
      {/* Left / Primary Royal-Blue Ludo Game Stage */}
      <section
        aria-labelledby="hero-play-heading"
        className="md:col-span-7 flex flex-col gap-gutter-md"
      >
        {invitedCode && (
          <div className="p-gutter-lg rounded-2xl bg-voice-live-tint border-2 border-voice-live shadow-[0_3px_0_0_rgba(17,128,58,0.25)] flex flex-col gap-gutter-sm animate-toast-pop">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-label text-label-sm text-voice-live">
                  WhatsApp / Link Invite
                </p>
                <h2 className="font-display text-headline-md text-light-on-surface">
                  Join room <span className="font-mono">{invitedCode}</span>
                </h2>
              </div>
              {onDismissInvite && (
                <button
                  type="button"
                  onClick={onDismissInvite}
                  aria-label="Dismiss invite"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-white/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {!user ? (
              <div className="flex flex-col gap-2">
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  Sign in with Google to join your friend&apos;s live voice match.
                </p>
                <GoogleSignInButton
                  fullWidth
                  label={`Sign in & Join ${invitedCode}`}
                  onSuccess={() => onJoinByCode(invitedCode)}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onJoinByCode(invitedCode)}
                className="w-full min-h-[46px] rounded-full bg-voice-live text-white font-label text-label-lg border-[1.5px] border-voice-live shadow-[0_2px_0_0_rgba(17,128,58,0.4)] hover:brightness-105 cursor-pointer"
              >
                Join Room {invitedCode} Now
              </button>
            )}
          </div>
        )}

        {/* Royal-Blue Classic Ludo Mode Board */}
        <article className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#0E3DA6] via-[#092C82] to-[#051B56] border-2 border-[#F5B82E] shadow-[0_6px_0_0_#04133D,0_14px_28px_-10px_rgba(4,19,61,0.55)] p-4 sm:p-5 md:p-6 text-white flex flex-col gap-4">
          {/* Subtle top highlight strip */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/12 to-transparent" />

          {/* Status & Account Row */}
          <div className="relative flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#06215E]/90 border border-[#34D399]/70 text-[#6EE7B7]">
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-label text-[11px] uppercase tracking-wider">
                Live Voice Chat
              </span>
            </span>
            <span className="font-mono text-[12px] text-[#FDE68A] tabular-nums">
              {user && profile?.friendCode
                ? `ID: ${profile.friendCode}`
                : 'Friends & Voice'}
            </span>
          </div>

          <h1 id="hero-play-heading" className="sr-only">
            LudoVox — Classic Ludo with Live Friend Voice Chat
          </h1>

          {/* Classic Ludo Pawns + Emblem */}
          <LudoHeroEmblem />

          {/* Compact Google Sign-In / Signed-In Player Strip */}
          {!user ? (
            <div className="relative p-3 rounded-2xl bg-[#04184A]/80 border border-[#60A5FA]/45 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-[#DBEAFE]">
                  <Globe className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
                  Sign in for online rooms &amp; friend voice chat
                </span>
              </div>
              <GoogleSignInButton fullWidth label="Continue with Google" />
            </div>
          ) : (
            <div className="relative px-3 py-2 rounded-2xl bg-[#04184A]/80 border border-[#F5B82E]/50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  src={profile?.photoURL || user.photoURL || ASSETS.avatarArjun}
                  alt={profile?.displayName || user.displayName || 'You'}
                  seat="blue"
                  sizeClass="w-8 h-8 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-label text-label-sm text-white truncate">
                    {profile?.displayName || user.displayName || 'Online Player'}
                  </p>
                  <p className="font-mono text-[11px] text-[#93C5FD] truncate">
                    {profile?.handle || 'Online ready'} · Voice sync ready
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5B82E]/15 border border-[#F5B82E]/60 font-mono text-[12px] text-[#FDE68A] shrink-0 tabular-nums">
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                {profile?.wins ?? 0}W
              </span>
            </div>
          )}

          {/* Classic Ludo Mode Cards — Row 1: ONLINE (Join Code), TEAM UP, FRIENDS (with Mic badge) */}
          <div className="relative grid grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => scrollToFriendsPanel('join')}
              className="group relative flex flex-col items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-b from-[#60A5FA]/35 via-[#1D4ED8]/70 to-[#0B2C78] border-2 border-[#F5B82E] shadow-[0_4px_0_#92400E] active:translate-y-[2px] active:shadow-[0_2px_0_#92400E] transition-transform cursor-pointer"
            >
              <span className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#22C55E] to-[#15803D] border-2 border-white/90 flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                <Globe className="w-6 h-6 text-white" aria-hidden="true" />
              </span>
              <span className="w-full py-1 px-1 rounded-lg bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-[#3B1D00] font-display font-extrabold text-[12px] sm:text-[13px] tracking-wide uppercase text-center shadow-sm">
                Online
              </span>
            </button>

            <button
              type="button"
              onClick={() => scrollToFriendsPanel('create', '2v2')}
              className="group relative flex flex-col items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-b from-[#60A5FA]/35 via-[#1D4ED8]/70 to-[#0B2C78] border-2 border-[#F5B82E] shadow-[0_4px_0_#92400E] active:translate-y-[2px] active:shadow-[0_2px_0_#92400E] transition-transform cursor-pointer"
            >
              <span className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#F97316] to-[#B45309] border-2 border-white/90 flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                <Swords className="w-6 h-6 text-white" aria-hidden="true" />
              </span>
              <span className="w-full py-1 px-1 rounded-lg bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-[#3B1D00] font-display font-extrabold text-[12px] sm:text-[13px] tracking-wide uppercase text-center shadow-sm">
                Team Up
              </span>
            </button>

            <button
              type="button"
              onClick={() => scrollToFriendsPanel('create')}
              className="group relative flex flex-col items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-b from-[#60A5FA]/35 via-[#1D4ED8]/70 to-[#0B2C78] border-2 border-[#F5B82E] shadow-[0_4px_0_#92400E] active:translate-y-[2px] active:shadow-[0_2px_0_#92400E] transition-transform cursor-pointer"
            >
              <span
                className="absolute -top-2 -right-1.5 w-6 h-6 rounded-full bg-gradient-to-b from-[#34D399] to-[#059669] border-2 border-white text-white flex items-center justify-center shadow-md"
                title="Live Voice Chat"
              >
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <span className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#EF4444] to-[#B91C1C] border-2 border-white/90 flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                <Users className="w-6 h-6 text-white" aria-hidden="true" />
              </span>
              <span className="w-full py-1 px-1 rounded-lg bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-[#3B1D00] font-display font-extrabold text-[12px] sm:text-[13px] tracking-wide uppercase text-center shadow-sm">
                Friends
              </span>
            </button>
          </div>

          {/* Classic Ludo Mode Cards — Row 2: COMPUTER & PASS N PLAY */}
          <div className="relative grid grid-cols-2 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleComputerClick}
              className="group flex items-center gap-2.5 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-b from-[#1E4BB8] to-[#082268] border-2 border-[#F5B82E]/90 shadow-[0_4px_0_#78350F] active:translate-y-[2px] active:shadow-[0_2px_0_#78350F] transition-transform cursor-pointer"
            >
              <span className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-b from-[#FBBF24] to-[#D97706] border-2 border-white/80 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <Bot className="w-5 h-5 text-[#3B1D00]" aria-hidden="true" />
              </span>
              <div className="text-left min-w-0">
                <p className="font-display font-extrabold text-[13px] sm:text-[14px] text-[#FEF08A] uppercase leading-tight">
                  Computer
                </p>
                <p className="font-body text-[11px] text-[#BFDBFE] truncate">
                  Offline vs bots
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={handlePassNPlayClick}
              className="group flex items-center gap-2.5 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-b from-[#1E4BB8] to-[#082268] border-2 border-[#F5B82E]/90 shadow-[0_4px_0_#78350F] active:translate-y-[2px] active:shadow-[0_2px_0_#78350F] transition-transform cursor-pointer"
            >
              <span className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-b from-[#38BDF8] to-[#0284C7] border-2 border-white/80 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <Hand className="w-5 h-5 text-white" aria-hidden="true" />
              </span>
              <div className="text-left min-w-0">
                <p className="font-display font-extrabold text-[13px] sm:text-[14px] text-[#FEF08A] uppercase leading-tight">
                  Pass n Play
                </p>
                <p className="font-body text-[11px] text-[#BFDBFE] truncate">
                  Same phone
                </p>
              </div>
            </button>
          </div>

          <div className="sm:hidden flex justify-center pt-1">
            <PWAInstallButton />
          </div>
        </article>

        {/* Quick-Access Secondary Strip on Desktop / Below on Mobile */}
        <section
          className="grid grid-cols-2 gap-gutter-md"
          aria-labelledby="quick-modes-heading"
        >
          <h2 id="quick-modes-heading" className="sr-only">
            Quick table options
          </h2>
          <button
            type="button"
            onClick={() => scrollToFriendsPanel('create', '5p')}
            className="text-left p-gutter-md rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] hover:border-seat-purple transition-colors flex items-center gap-3 cursor-pointer"
          >
            <span className="w-9 h-9 shrink-0 rounded-xl bg-seat-purple-tint text-seat-purple flex items-center justify-center">
              <Users className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-title text-[15px] text-light-on-surface leading-tight truncate">
                5P Pentagon
              </p>
              <p className="font-body text-[12px] text-light-on-surface-variant truncate">
                5 players · Live mic
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onCreateRoom({
                playerCount: 4,
                mode: 'quick',
                voiceMode,
                difficulty: 'hard',
              })
            }
            className="text-left p-gutter-md rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] hover:border-seat-amber transition-colors flex items-center gap-3 cursor-pointer"
          >
            <span className="w-9 h-9 shrink-0 rounded-xl bg-seat-amber-tint text-seat-amber flex items-center justify-center">
              <Timer className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-title text-[15px] text-light-on-surface leading-tight truncate">
                Quick Rush
              </p>
              <p className="font-body text-[12px] text-light-on-surface-variant truncate">
                2 coins · 15s turns
              </p>
            </div>
          </button>
        </section>
      </section>

      {/* Right / Secondary Column: SELECT PLAYERS + Create / Join Friends Voice Lobby */}
      <div className="md:col-span-5 flex flex-col gap-gutter-lg">
        <section
          ref={friendsPanelRef}
          aria-labelledby="select-players-heading"
          className="flex flex-col gap-3"
        >
          {/* SELECT PLAYERS Royal-Blue Box */}
          <div className="rounded-3xl bg-gradient-to-b from-[#0E3AA0] to-[#061D59] border-2 border-[#F5B82E] shadow-[0_5px_0_0_#04133D] p-4 flex flex-col gap-3">
            <h2
              id="select-players-heading"
              className="font-display font-extrabold text-[15px] tracking-wider uppercase text-center text-[#FDE047] drop-shadow-sm"
            >
              Select Players
            </h2>

            <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Select players board">
              {([
                { id: '4p' as LobbyChoice, label: '4P Classic', Board: MiniBoard4P },
                { id: '2v2' as LobbyChoice, label: 'Team Up', Board: MiniBoardTeamUp },
                { id: '5p' as LobbyChoice, label: '5P Board', Board: MiniBoard5P },
              ]).map(({ id, label, Board }) => {
                const selected = lobbyChoice === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectLobbyChoice(id)}
                    className={`relative flex flex-col items-center gap-1.5 p-2 rounded-xl border-2 transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#1D4ED8]/65 border-[#FDE047] shadow-[0_0_0_2px_rgba(253,224,71,0.35)] scale-[1.02]'
                        : 'bg-[#04184A]/70 border-white/25 hover:border-[#F5B82E]/70'
                    }`}
                  >
                    <span className="font-label text-[11px] text-white whitespace-nowrap">
                      {label}
                    </span>
                    <Board />
                    {selected && (
                      <span
                        className="absolute -bottom-2 w-5 h-5 rounded-full bg-gradient-to-b from-[#FDE047] to-[#D97706] border-2 border-[#061D59] text-[#3B1D00] flex items-center justify-center shadow"
                        aria-hidden="true"
                      >
                        <Check className="w-3 h-3" strokeWidth={3.5} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Create / Join Tabbed Friends Lobby Panel */}
          <div className="rounded-3xl bg-gradient-to-b from-[#0E3AA0] to-[#051B54] border-2 border-[#F5B82E] shadow-[0_6px_0_0_#04133D] overflow-hidden text-white">
            {/* Tabs */}
            <div className="grid grid-cols-2 border-b-2 border-[#F5B82E]" role="tablist" aria-label="Friends room mode">
              <button
                type="button"
                role="tab"
                aria-selected={friendsTab === 'create'}
                onClick={() => setFriendsTab('create')}
                className={`py-2.5 font-display font-extrabold text-[15px] tracking-wide transition-colors cursor-pointer ${
                  friendsTab === 'create'
                    ? 'bg-[#0E3AA0] text-[#FDE047] shadow-inner'
                    : 'bg-[#041542] text-[#93C5FD] hover:text-white'
                }`}
              >
                Create
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={friendsTab === 'join'}
                onClick={() => setFriendsTab('join')}
                className={`py-2.5 font-display font-extrabold text-[15px] tracking-wide border-l-2 border-[#F5B82E]/60 transition-colors cursor-pointer ${
                  friendsTab === 'join'
                    ? 'bg-[#0E3AA0] text-[#FDE047] shadow-inner'
                    : 'bg-[#041542] text-[#93C5FD] hover:text-white'
                }`}
              >
                Join
              </button>
            </div>

            {friendsTab === 'create' ? (
              <div className="p-4 flex flex-col gap-3.5" role="tabpanel">
                <p className="font-display font-extrabold text-[14px] tracking-wider uppercase text-center text-[#FEF08A]">
                  Select Lobby
                </p>

                {/* Prominent Voice Chat Toggle Switch */}
                <button
                  type="button"
                  aria-pressed={isOpenMic}
                  onClick={() => onVoiceModeChange(isOpenMic ? 'ptt' : 'open')}
                  className="mx-auto w-full max-w-[260px] flex items-center justify-between gap-3 px-3 py-2 rounded-full bg-[#04184A]/85 border-2 border-[#F5B82E] shadow-inner cursor-pointer"
                >
                  <span
                    className={`relative w-12 h-7 rounded-full border-2 transition-colors flex items-center ${
                      isOpenMic
                        ? 'bg-[#16A34A] border-[#86EFAC]'
                        : 'bg-[#1E3A8A] border-[#93C5FD]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        isOpenMic ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span className="flex items-center gap-1.5 font-display font-bold text-[14px] text-white">
                    {isOpenMic ? (
                      <Mic className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
                    ) : (
                      <Pointer className="w-4 h-4 text-[#FDE047]" aria-hidden="true" />
                    )}
                    Voice Chat
                  </span>
                </button>
                <p className="text-center font-body text-[12px] text-[#BFDBFE] -mt-2">
                  {isOpenMic
                    ? 'Open Mic ON · Friends hear you live (allow mic)'
                    : 'Push-to-Talk · Hold mic button when speaking'}
                </p>

                {/* Difficulty Selector */}
                <div className="flex flex-col gap-1.5">
                  <div
                    className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#04184A]/90 border border-[#60A5FA]/40"
                    role="group"
                    aria-label="Game difficulty"
                  >
                    {DIFFICULTY_ORDER.map((level) => {
                      const meta = DIFFICULTY_META[level];
                      const active = difficulty === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onDifficultyChange(level)}
                          className={`min-h-[38px] px-2 rounded-full font-label text-label-sm transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-[#3B1D00] shadow-sm'
                              : 'text-[#BFDBFE] hover:text-white'
                          }`}
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-center font-body text-[11px] text-[#93C5FD]">
                    {DIFFICULTY_META[difficulty].shortHint}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCreateClick}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-b from-[#FDE047] to-[#F59E0B] text-[#3B1D00] border-2 border-[#FEF9C3] shadow-[0_4px_0_#92400E] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_2px_0_#92400E] transition-transform cursor-pointer"
                >
                  <PhoneCall className="w-5 h-5" aria-hidden="true" />
                  <span className="font-display font-extrabold text-[15px]">
                    Create {effectiveCount}P {effectiveMode === '2v2' ? 'Team' : 'Voice'} Room
                  </span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleJoinSubmit}
                className="p-4 flex flex-col gap-3.5"
                role="tabpanel"
              >
                <label
                  htmlFor="room-code-input"
                  className="font-display font-extrabold text-[14px] tracking-wider uppercase text-center text-[#FEF08A]"
                >
                  Enter Room Code or Link
                </label>

                <input
                  id="room-code-input"
                  type="text"
                  value={roomCode}
                  onChange={(e) => {
                    setRoomCode(e.target.value);
                    if (codeError) setCodeError('');
                  }}
                  placeholder="VOX-842 or paste WhatsApp invite"
                  className="w-full min-h-[46px] px-4 rounded-full bg-[#04184A] border-2 border-[#F5B82E]/80 font-mono text-mono-md text-white placeholder:text-[#93C5FD]/70 focus:outline-none focus:border-[#FDE047]"
                />

                {(codeError || joinError) && (
                  <p className="font-body text-label-sm text-[#FCA5A5] text-center" role="alert">
                    {codeError || joinError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-b from-[#4ADE80] to-[#16A34A] text-[#052E16] border-2 border-[#DCFCE7] shadow-[0_4px_0_#14532D] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_2px_0_#14532D] transition-transform cursor-pointer"
                >
                  <Mic className="w-5 h-5" aria-hidden="true" />
                  <span className="font-display font-extrabold text-[15px]">
                    Join Voice Room
                  </span>
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Real Personal Friends List Strip */}
        <section className="flex flex-col gap-gutter-sm" aria-labelledby="friends-list-heading">
          <div className="flex items-center justify-between">
            <h2 id="friends-list-heading" className="font-title text-title-md text-light-on-surface">
              My Friends ({friends.length})
            </h2>
            <button
              type="button"
              onClick={onOpenFriends}
              className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>

          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col gap-gutter-md">
            {user && profile?.friendCode && (
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-light-outline-variant">
                <div className="min-w-0">
                  <p className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">
                    My Friend Code
                  </p>
                  <p className="font-mono text-mono-md text-light-primary tabular-nums">
                    {profile.friendCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyFriendCode}
                  className="min-h-[34px] inline-flex items-center gap-1 px-3 rounded-full bg-seat-blue-tint text-light-primary border border-seat-blue font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            {friends.length === 0 ? (
              <div className="flex items-center justify-between gap-3">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {user
                    ? 'Add friends by Friend Code to invite them directly.'
                    : 'Sign in with Google to use Friend Codes & your friends list.'}
                </p>
                <button
                  type="button"
                  onClick={onOpenFriends}
                  className="shrink-0 min-h-[38px] px-4 rounded-full bg-light-primary text-white font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Add Friend
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {friends.slice(0, 4).map((friend) => (
                  <div key={friend.uid} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={friend.photoURL || ASSETS.avatarMaya}
                        alt={friend.displayName}
                        seat="blue"
                        sizeClass="w-8 h-8 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-label text-label-sm text-light-on-surface truncate">
                          {friend.displayName}
                        </p>
                        <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
                          {friend.friendCode}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInviteFriend(friend)}
                      className="shrink-0 min-h-[34px] px-3 rounded-full bg-light-primary text-white font-label text-label-sm cursor-pointer whitespace-nowrap"
                    >
                      Invite
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>
      </div>
    </div>
  );
}
