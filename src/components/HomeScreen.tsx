import { useEffect, useState, type FormEvent } from 'react';
import {
  AudioLines,
  Globe,
  Mic,
  PhoneCall,
  Pointer,
  Timer,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { ASSETS, DIFFICULTY_META, DIFFICULTY_ORDER } from '../data/assets';
import type { GameDifficulty, GameMode, PlayerCount, VoiceMode } from '../game/types';
import { extractRoomCode } from '../utils/invite';
import { useAuth } from './AuthContext';
import { Avatar } from './Avatar';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeScreenProps {
  voiceMode: VoiceMode;
  playerCount: PlayerCount;
  difficulty: GameDifficulty;
  liveOnlineRoomsCount?: number;
  joinError?: string;
  invitedCode?: string | null;
  onDismissInvite?: () => void;
  onVoiceModeChange: (mode: VoiceMode) => void;
  onPlayerCountChange: (count: PlayerCount) => void;
  onDifficultyChange: (difficulty: GameDifficulty) => void;
  onCreateRoom: () => void;
  onJoinByCode: (code: string) => void;
  onPullUpChair: () => void;
  onSelectMode: (mode: GameMode, count?: PlayerCount) => void;
  onOpenLobbies: () => void;
}

export function HomeScreen({
  voiceMode,
  playerCount,
  difficulty,
  liveOnlineRoomsCount = 0,
  joinError = '',
  invitedCode = null,
  onDismissInvite,
  onVoiceModeChange,
  onPlayerCountChange,
  onDifficultyChange,
  onCreateRoom,
  onJoinByCode,
  onPullUpChair,
  onSelectMode,
  onOpenLobbies,
}: HomeScreenProps) {
  const { user, profile } = useAuth();
  const [roomCode, setRoomCode] = useState(invitedCode ?? '');
  const [codeError, setCodeError] = useState('');

  useEffect(() => {
    if (invitedCode) {
      setRoomCode(invitedCode);
    }
  }, [invitedCode]);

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

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl items-start">
      {/* Left / Primary Column: Instant Create & Join Voice Room */}
      <section aria-labelledby="hero-play-heading" className="md:col-span-7 flex flex-col gap-gutter-md">
        {invitedCode && (
          <div className="p-gutter-lg rounded-xl bg-voice-live-tint border-2 border-voice-live shadow-[0_3px_0_0_rgba(17,128,58,0.22)] flex flex-col gap-gutter-sm animate-toast-pop">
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
                  Sign in with Google to join your friend&apos;s live match from anywhere in India.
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

        <article className="p-gutter-xl md:p-8 rounded-xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_3px_0_0_rgba(24,28,31,0.1)] flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
              <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-1 rounded-full bg-voice-live-tint text-voice-live border-[1.5px] border-voice-live">
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="font-label text-label-sm">HD Voice Ready</span>
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {user
                  ? liveOnlineRoomsCount > 0
                    ? `${liveOnlineRoomsCount} live online`
                    : 'Online ready'
                  : '1,420 online'}
              </span>
            </div>

            <h1
              id="hero-play-heading"
              className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance mt-gutter-xs"
            >
              Play &amp; talk in one tap
            </h1>
            <p className="font-body text-body-md md:text-body-lg text-light-on-surface-variant max-w-prose">
              Start a 4 or 5 player online voice match with crisp audio or jump in with a code.
            </p>
          </div>

          {/* Easy Google Sign-In strip / Signed-In Online Profile */}
          {!user ? (
            <div className="p-gutter-md rounded-lg bg-seat-blue-tint border-[1.5px] border-seat-blue/40 flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-primary">
                  <Globe className="w-4 h-4" aria-hidden="true" />
                  Sign in for real online matches &amp; saved wins
                </span>
              </div>
              <GoogleSignInButton fullWidth label="Continue with Google" />
            </div>
          ) : (
            <div className="px-gutter-md py-2.5 rounded-lg bg-seat-blue-tint border-[1.5px] border-seat-blue/40 flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-2 min-w-0">
                <Avatar
                  src={profile?.photoURL || user.photoURL || ASSETS.avatarArjun}
                  alt={profile?.displayName || user.displayName || 'You'}
                  seat="blue"
                  sizeClass="w-8 h-8 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-label text-label-sm text-light-on-surface truncate">
                    {profile?.displayName || user.displayName || 'Online Player'}
                  </p>
                  <p className="font-mono text-[11px] text-light-primary truncate">
                    {profile?.handle || 'Online ready'} · Real-time sync on
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-mono-sm text-light-primary shrink-0 tabular-nums">
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                {profile?.wins ?? 0}W
              </span>
            </div>
          )}

          {/* Table Size (4P / 5P) + Voice Mode Selector + 1-Tap Create */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="grid grid-cols-2 gap-gutter-sm p-1 rounded-full bg-light-surface-container border border-light-outline-variant" role="group" aria-label="Players count">
              <button
                type="button"
                aria-pressed={playerCount === 4}
                onClick={() => onPlayerCountChange(4)}
                className={`min-h-[42px] py-1.5 px-gutter-md rounded-full font-label text-label-sm flex items-center justify-center gap-gutter-xs transition-colors whitespace-nowrap cursor-pointer ${
                  playerCount === 4
                    ? 'bg-light-primary text-light-on-primary shadow-[0_1px_0_0_rgba(0,0,0,0.2)]'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>4 Players (4P)</span>
              </button>
              <button
                type="button"
                aria-pressed={playerCount === 5}
                onClick={() => onPlayerCountChange(5)}
                className={`min-h-[42px] py-1.5 px-gutter-md rounded-full font-label text-label-sm flex items-center justify-center gap-gutter-xs transition-colors whitespace-nowrap cursor-pointer ${
                  playerCount === 5
                    ? 'bg-seat-purple text-white shadow-[0_1px_0_0_rgba(0,0,0,0.2)]'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>5 Players (5P)</span>
              </button>
            </div>

            <div
              className="grid grid-cols-2 gap-gutter-sm p-1 rounded-full bg-light-surface-container border border-light-outline-variant"
              role="group"
              aria-label="Voice mode"
            >
              <button
                type="button"
                aria-pressed={voiceMode === 'open'}
                onClick={() => onVoiceModeChange('open')}
                className={`min-h-[42px] py-1.5 px-gutter-md rounded-full font-label text-label-sm flex items-center justify-center gap-gutter-xs transition-colors whitespace-nowrap cursor-pointer ${
                  voiceMode === 'open'
                    ? 'bg-voice-live text-light-on-primary shadow-[0_1px_0_0_rgba(0,0,0,0.2)]'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Mic</span>
              </button>
              <button
                type="button"
                aria-pressed={voiceMode === 'ptt'}
                onClick={() => onVoiceModeChange('ptt')}
                className={`min-h-[42px] py-1.5 px-gutter-md rounded-full font-label text-label-sm flex items-center justify-center gap-gutter-xs transition-colors whitespace-nowrap cursor-pointer ${
                  voiceMode === 'ptt'
                    ? 'bg-voice-live text-light-on-primary shadow-[0_1px_0_0_rgba(0,0,0,0.2)]'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Pointer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Push-to-Talk</span>
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <div
                className="grid grid-cols-3 gap-1 p-1 rounded-full bg-light-surface-container border border-light-outline-variant"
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
                      className={`min-h-[40px] py-1.5 px-2 rounded-full font-label text-label-sm flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer ${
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
              <p className="font-body text-[12px] text-light-on-surface-variant text-center">
                {DIFFICULTY_META[difficulty].shortHint}
              </p>
            </div>

            <button
              type="button"
              onClick={onCreateRoom}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[2px] active:shadow-none transition-transform cursor-pointer"
            >
              <PhoneCall className="w-5 h-5" aria-hidden="true" />
              <span className="font-label text-label-lg">
                Create {playerCount}P {user ? 'Online' : 'Voice'} Room
              </span>
            </button>

            <div className="sm:hidden flex justify-center pt-1">
              <PWAInstallButton />
            </div>
          </div>

          {/* Inline Join with Room Code or Pasted Invite Link */}
          <form
            onSubmit={handleJoinSubmit}
            className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs"
          >
            <label htmlFor="room-code-input" className="font-label text-label-sm text-light-on-surface-variant">
              Have a join code or WhatsApp invite link?
            </label>
            <div className="flex items-center gap-gutter-sm">
              <input
                id="room-code-input"
                type="text"
                value={roomCode}
                onChange={(e) => {
                  setRoomCode(e.target.value);
                  if (codeError) setCodeError('');
                }}
                placeholder="VOX-842 or paste invite link"
                className="flex-1 min-w-0 min-h-[44px] px-gutter-md py-gutter-sm rounded-full bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-mono text-mono-md text-light-on-surface placeholder:text-light-on-surface-variant/70 focus:outline-none focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30"
              />
              <button
                type="submit"
                className="shrink-0 min-h-[44px] inline-flex items-center justify-center px-gutter-lg py-gutter-sm rounded-full bg-light-surface-container-lowest text-light-primary border-[1.5px] border-light-primary shadow-[0_2px_0_0_rgba(0,38,130,0.18)] hover:bg-seat-blue-tint active:translate-y-[1px] active:shadow-none transition-transform cursor-pointer"
              >
                <span className="font-label text-label-lg">Join</span>
              </button>
            </div>
            {(codeError || joinError) && (
              <p className="font-body text-label-sm text-light-error pl-3" role="alert">
                {codeError || joinError}
              </p>
            )}
          </form>
        </article>
      </section>

      {/* Right / Secondary Column: Active Friend Tables + Game Modes */}
      <div className="md:col-span-5 flex flex-col gap-gutter-xl">
        {/* Active Friend Tables Strip */}
        <section className="flex flex-col gap-gutter-sm" aria-labelledby="friends-tables-heading">
          <div className="flex items-center justify-between">
            <h2 id="friends-tables-heading" className="font-title text-title-md text-light-on-surface">
              Friends on mic now
            </h2>
            <span className="font-label text-label-sm text-voice-live flex items-center gap-gutter-xs">
              <AudioLines className="w-3.5 h-3.5" aria-hidden="true" />
              2 tables live
            </span>
          </div>

          <article className="p-gutter-lg rounded-lg bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h3 className="font-title text-title-md text-light-on-surface truncate">
                    Midnight Chai Table
                  </h3>
                  <span className="font-mono text-mono-sm text-light-primary bg-seat-blue-tint px-gutter-sm py-0.5 rounded-sm tabular-nums shrink-0">
                    VOX-842
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Maya &amp; Kiran talking · 1 seat open
                </p>
              </div>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full bg-voice-live-tint text-voice-live border-[1.5px] border-voice-live shrink-0 whitespace-nowrap">
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="font-label text-label-sm">Open Mic</span>
              </span>
            </div>

            <div className="flex items-center justify-between gap-gutter-md">
              <div className="flex items-center -space-x-2">
                <Avatar src={ASSETS.avatarMaya} alt="Maya" seat="red" sizeClass="w-8 h-8" />
                <Avatar src={ASSETS.avatarKiran} alt="Kiran" seat="green" sizeClass="w-8 h-8" />
                <Avatar src={ASSETS.avatarZara} alt="Zara" seat="amber" sizeClass="w-8 h-8" />
                <div className="w-8 h-8 rounded-full border-[1.5px] border-dashed border-light-outline-variant bg-light-surface-container-low flex items-center justify-center">
                  <span className="font-label text-label-sm text-light-on-surface-variant">+1</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onPullUpChair}
                className="min-h-[40px] inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[2px] active:shadow-none transition-transform whitespace-nowrap cursor-pointer"
              >
                <span className="font-label text-label-lg">Pull Up Chair</span>
              </button>
            </div>
          </article>
        </section>

        {/* Compact Game Modes Strip */}
        <section className="flex flex-col gap-gutter-md" aria-labelledby="modes-heading">
          <div className="flex items-center justify-between">
            <h2 id="modes-heading" className="font-title text-title-md text-light-on-surface">
              Pick your table rules
            </h2>
            <button
              type="button"
              onClick={onOpenLobbies}
              className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
            >
              See all
            </button>
          </div>

          <div className="grid grid-cols-2 gap-gutter-md items-stretch">
            <button
              type="button"
              onClick={() => onSelectMode('classic', 5)}
              className="h-full text-left p-gutter-lg rounded-lg bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] hover:bg-light-surface-container-low hover:border-seat-purple transition-colors flex flex-col gap-gutter-sm cursor-pointer"
            >
              <span className="w-9 h-9 rounded-DEFAULT bg-seat-purple-tint text-seat-purple flex items-center justify-center">
                <Users className="w-5 h-5" aria-hidden="true" />
              </span>
              <h3 className="font-title text-title-md text-light-on-surface">5P Pentagon</h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                5 members · HD voice ring
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSelectMode('quick', 4)}
              className="h-full text-left p-gutter-lg rounded-lg bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] hover:bg-light-surface-container-low hover:border-seat-amber transition-colors flex flex-col gap-gutter-sm cursor-pointer"
            >
              <span className="w-9 h-9 rounded-DEFAULT bg-seat-amber-tint text-seat-amber flex items-center justify-center">
                <Timer className="w-5 h-5" aria-hidden="true" />
              </span>
              <h3 className="font-title text-title-md text-light-on-surface">Quick Rush</h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                2 coins home · 15s turns
              </p>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
