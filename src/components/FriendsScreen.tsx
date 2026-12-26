import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  PhoneCall,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { ASSETS } from '../data/assets';
import type { FriendEntry } from '../game/friendsService';
import { copyTextSafe } from '../utils/invite';
import { useAuth } from './AuthContext';
import { Avatar } from './Avatar';
import { GoogleSignInButton } from './GoogleSignInButton';

interface FriendsScreenProps {
  friends: FriendEntry[];
  onAddFriend: (code: string) => Promise<{ ok: true; friend: FriendEntry } | { ok: false; error: string }>;
  onRemoveFriend: (friendUid: string) => Promise<void>;
  onInviteFriendToRoom: (friend: FriendEntry) => void;
  onJoinByRoomCode: (code: string) => void;
}

export function FriendsScreen({
  friends,
  onAddFriend,
  onRemoveFriend,
  onInviteFriendToRoom,
  onJoinByRoomCode,
}: FriendsScreenProps) {
  const { user, profile } = useAuth();
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedMyCode, setCopiedMyCode] = useState(false);

  const myCode = profile?.friendCode || '';

  const handleCopyMyCode = async () => {
    if (!myCode) return;
    await copyTextSafe(myCode);
    setCopiedMyCode(true);
    window.setTimeout(() => setCopiedMyCode(false), 1800);
  };

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!friendCodeInput.trim()) {
      setStatusMsg({ kind: 'err', text: 'Enter your friend’s code like LV-A1B2C3.' });
      return;
    }
    setSubmitting(true);
    setStatusMsg(null);
    const res = await onAddFriend(friendCodeInput);
    setSubmitting(false);
    if (res.ok) {
      setFriendCodeInput('');
      setStatusMsg({ kind: 'ok', text: `Added ${res.friend.displayName} (${res.friend.handle})!` });
    } else {
      setStatusMsg({ kind: 'err', text: res.error });
    }
  };

  const handleJoinRoomSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    onJoinByRoomCode(roomCodeInput.trim());
  };

  if (!user) {
    return (
      <section className="max-w-md mx-auto p-gutter-xl rounded-3xl bg-gradient-to-b from-[#0E3DA6] to-[#061D59] border-2 border-[#F5B82E] shadow-[0_6px_0_0_#04133D] text-white flex flex-col gap-gutter-md text-center">
        <span className="mx-auto w-14 h-14 rounded-2xl bg-[#FDE047] text-[#3B1D00] flex items-center justify-center shadow">
          <Users className="w-7 h-7" aria-hidden="true" />
        </span>
        <h1 className="font-display text-headline-lg text-[#FDE047]">Friends List</h1>
        <p className="font-body text-body-md text-[#DBEAFE]">
          Sign in with Google to get your personal Friend Code, add your friends, and jump straight into private voice matches.
        </p>
        <GoogleSignInButton fullWidth label="Continue with Google" />
      </section>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg md:gap-gutter-xl items-start">
      {/* Left Column: My Friend Code + Add Friend + Join Room by Code */}
      <div className="md:col-span-5 flex flex-col gap-gutter-md">
        <section className="p-gutter-lg rounded-3xl bg-gradient-to-b from-[#0E3DA6] to-[#061D59] border-2 border-[#F5B82E] shadow-[0_6px_0_0_#04133D] text-white flex flex-col gap-3">
          <span className="font-label text-label-sm uppercase tracking-wider text-[#FDE047]">
            Your Friend Code
          </span>
          <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-[#04184A] border border-[#F5B82E]/70">
            <span className="font-mono text-headline-md tracking-wider text-white tabular-nums">
              {myCode || '...'}
            </span>
            <button
              type="button"
              onClick={handleCopyMyCode}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-full bg-gradient-to-b from-[#FDE047] to-[#EAB308] text-[#3B1D00] font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              {copiedMyCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedMyCode ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <p className="font-body text-[12px] text-[#BFDBFE]">
            Share this code so friends can add you once and invite you to any match.
          </p>
        </section>

        <form
          onSubmit={handleAddSubmit}
          className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col gap-3"
        >
          <h2 className="font-title text-title-md text-light-on-surface flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-light-primary" aria-hidden="true" />
            Add Friend by Code
          </h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={friendCodeInput}
              onChange={(e) => setFriendCodeInput(e.target.value)}
              placeholder="LV-A1B2C3"
              aria-label="Friend code"
              className="flex-1 min-w-0 min-h-[44px] px-4 rounded-full bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-mono text-mono-md uppercase text-light-on-surface focus:outline-none focus:border-light-primary"
            />
            <button
              type="submit"
              disabled={submitting}
              className="shrink-0 min-h-[44px] px-5 rounded-full bg-light-primary text-white font-label text-label-lg border-[1.5px] border-light-primary shadow-[0_2px_0_0_rgba(0,38,130,0.3)] hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Adding...' : 'Add'}
            </button>
          </div>
          {statusMsg && (
            <p
              role={statusMsg.kind === 'err' ? 'alert' : 'status'}
              className={`font-body text-label-sm ${
                statusMsg.kind === 'ok' ? 'text-voice-live' : 'text-light-error'
              }`}
            >
              {statusMsg.text}
            </p>
          )}
        </form>

        <form
          onSubmit={handleJoinRoomSubmit}
          className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col gap-3"
        >
          <h2 className="font-title text-title-md text-light-on-surface flex items-center gap-2">
            <PhoneCall className="w-5 h-5 text-voice-live" aria-hidden="true" />
            Join Friend&apos;s Room Code
          </h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value)}
              placeholder="VOX-842 or invite link"
              aria-label="Room code or link"
              className="flex-1 min-w-0 min-h-[44px] px-4 rounded-full bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-mono text-mono-md text-light-on-surface focus:outline-none focus:border-light-primary"
            />
            <button
              type="submit"
              className="shrink-0 min-h-[44px] px-5 rounded-full bg-voice-live text-white font-label text-label-lg border-[1.5px] border-voice-live shadow-[0_2px_0_0_rgba(17,128,58,0.3)] hover:brightness-105 cursor-pointer"
            >
              Join
            </button>
          </div>
        </form>
      </div>

      {/* Right Column: Saved Friends List */}
      <section className="md:col-span-7 flex flex-col gap-gutter-sm" aria-labelledby="my-friends-heading">
        <div className="flex items-center justify-between">
          <h1 id="my-friends-heading" className="font-display text-headline-lg text-light-on-surface">
            My Friends ({friends.length})
          </h1>
        </div>

        {friends.length === 0 ? (
          <div className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-dashed border-light-outline-variant text-center flex flex-col items-center gap-2">
            <Users className="w-8 h-8 text-light-on-surface-variant" aria-hidden="true" />
            <p className="font-title text-title-md text-light-on-surface">No friends added yet</p>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-xs">
              Ask a friend for their code (like LV-A1B2C3) and add them above to play private voice matches anytime.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {friends.map((friend) => (
              <article
                key={friend.uid}
                className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.06)] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    src={friend.photoURL || ASSETS.avatarMaya}
                    alt={friend.displayName}
                    seat="blue"
                    sizeClass="w-11 h-11 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-title text-title-md text-light-on-surface truncate">
                      {friend.displayName}
                    </p>
                    <p className="font-mono text-[12px] text-light-on-surface-variant truncate">
                      {friend.handle} · {friend.friendCode}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onInviteFriendToRoom(friend)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-full bg-light-primary text-white font-label text-label-sm border-[1.5px] border-light-primary shadow-[0_2px_0_0_rgba(0,38,130,0.28)] hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Invite</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveFriend(friend.uid).catch(() => {});
                    }}
                    aria-label={`Remove ${friend.displayName}`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-seat-red-tint hover:text-seat-red cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
