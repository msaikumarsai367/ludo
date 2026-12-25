import { useState } from 'react';
import { Globe, Mic, Plus, Pointer } from 'lucide-react';
import { DIFFICULTY_META, DIFFICULTY_ORDER, SEAT_META } from '../data/assets';
import type { GameDifficulty, GameMode, LobbyTable, PlayerCount, VoiceMode } from '../game/types';
import { GoogleSignInButton } from './GoogleSignInButton';

type LobbyFilter = 'all' | '4p' | '5p' | 'open' | 'ptt' | 'quick';

interface LobbiesScreenProps {
  lobbies: LobbyTable[];
  onlineLobbies?: LobbyTable[];
  isOnlineSignedIn: boolean;
  initialFilter?: LobbyFilter;
  onJoinLobby: (lobby: LobbyTable) => void;
  onCreateLobby: (
    name: string,
    mode: GameMode,
    voiceMode: VoiceMode,
    playerCount: PlayerCount,
    difficulty: GameDifficulty,
    isPublic: boolean
  ) => void;
}

const FILTER_OPTIONS: Array<{ id: LobbyFilter; label: string }> = [
  { id: 'all', label: 'All Tables' },
  { id: '4p', label: '4 Players' },
  { id: '5p', label: '5 Players' },
  { id: 'open', label: 'Open Mic' },
  { id: 'ptt', label: 'Push-to-Talk' },
  { id: 'quick', label: 'Quick Rush' },
];

export function LobbiesScreen({
  lobbies,
  onlineLobbies = [],
  isOnlineSignedIn,
  initialFilter = 'all',
  onJoinLobby,
  onCreateLobby,
}: LobbiesScreenProps) {
  const [filter, setFilter] = useState<LobbyFilter>(initialFilter);
  const [showCreate, setShowCreate] = useState(false);
  const [tableName, setTableName] = useState('Evening Ludo Table');
  const [newMode, setNewMode] = useState<GameMode>('classic');
  const [newVoice, setNewVoice] = useState<VoiceMode>('open');
  const [newCount, setNewCount] = useState<PlayerCount>(4);
  const [newDifficulty, setNewDifficulty] = useState<GameDifficulty>('medium');
  const [isPublic, setIsPublic] = useState(true);

  const combinedLobbies = [...onlineLobbies, ...lobbies];
  const filteredLobbies = combinedLobbies.filter((table) => {
    if (filter === 'all') return true;
    if (filter === '4p') return table.playerCount === 4;
    if (filter === '5p') return table.playerCount === 5;
    if (filter === 'open') return table.voiceMode === 'open';
    if (filter === 'ptt') return table.voiceMode === 'ptt';
    if (filter === 'quick') return table.mode === 'quick';
    return true;
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tableName.trim() || 'Evening Ludo Table';
    onCreateLobby(
      cleaned,
      newCount === 5 && newMode === '2v2' ? 'classic' : newMode,
      newVoice,
      newCount,
      newDifficulty,
      isPublic
    );
    setShowCreate(false);
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-md">
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface">
              Online Lobbies
            </h1>
            <span className="font-mono text-mono-sm text-light-primary bg-seat-blue-tint px-gutter-sm py-1 rounded-full tabular-nums whitespace-nowrap">
              {filteredLobbies.length} open
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full bg-light-surface-container-lowest text-light-primary border-[1.5px] border-light-primary shadow-[0_2px_0_0_rgba(0,38,130,0.16)] hover:bg-seat-blue-tint font-label text-label-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Host Table</span>
          </button>
        </div>

        {/* Sign-in prompt banner for real online multiplayer */}
        {!isOnlineSignedIn && (
          <div className="p-gutter-md rounded-lg bg-seat-blue-tint border-[1.5px] border-seat-blue/40 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-md text-light-on-surface flex items-center gap-2">
              <Globe className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
              <span>Sign in with Google to host or join live online rooms.</span>
            </p>
            <GoogleSignInButton compact label="Sign in" />
          </div>
        )}

        {/* Mode & Voice Filter Chips */}
        <div
          className="flex items-center gap-gutter-sm overflow-x-auto no-scrollbar scroll-x-touch pb-gutter-xs"
          role="group"
          aria-label="Filter tables"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isSelected = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setFilter(opt.id)}
                className={`shrink-0 snap-start min-h-[38px] inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full border-[1.5px] font-label text-label-sm transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low'
                }`}
              >
                {opt.id === 'open' && (
                  <Mic
                    className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-voice-live'}`}
                    aria-hidden="true"
                  />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Optional Inline Host Table Drawer */}
      {showCreate && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-gutter-lg rounded-xl bg-light-surface-container-lowest border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.18)] flex flex-col gap-gutter-md animate-toast-pop"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface">
              Host a new {isOnlineSignedIn ? 'online' : 'instant'} table
            </h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Table name</span>
              <input
                type="text"
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                maxLength={28}
                className="min-h-[42px] px-gutter-md rounded-DEFAULT bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Members</span>
              <select
                value={newCount}
                onChange={(e) => setNewCount(Number(e.target.value) as PlayerCount)}
                className="min-h-[42px] px-gutter-md rounded-DEFAULT bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              >
                <option value={4}>4 Players (4P)</option>
                <option value={5}>5 Players (5P)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Game rules</span>
              <select
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as GameMode)}
                className="min-h-[42px] px-gutter-md rounded-DEFAULT bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              >
                <option value="classic">Classic</option>
                {newCount === 4 && <option value="2v2">2v2 Team Voice</option>}
                <option value="quick">Quick Rush (2 home)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Difficulty</span>
              <select
                value={newDifficulty}
                onChange={(e) => setNewDifficulty(e.target.value as GameDifficulty)}
                className="min-h-[42px] px-gutter-md rounded-DEFAULT bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              >
                {DIFFICULTY_ORDER.map((level) => (
                  <option key={level} value={level}>
                    {DIFFICULTY_META[level].label} — {DIFFICULTY_META[level].turnSeconds}s
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Voice mode</span>
              <select
                value={newVoice}
                onChange={(e) => setNewVoice(e.target.value as VoiceMode)}
                className="min-h-[42px] px-gutter-md rounded-DEFAULT bg-light-surface-container-low border-[1.5px] border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              >
                <option value="open">Open Mic (HD)</option>
                <option value="ptt">Push-to-Talk</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="w-4 h-4 accent-light-primary rounded"
              />
              <span>List in Public Online Lobbies</span>
            </label>

            <button
              type="submit"
              className="min-h-[42px] px-gutter-xl rounded-full bg-light-primary text-light-on-primary font-label text-label-lg border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[1px] active:shadow-none transition-transform cursor-pointer"
            >
              Open Table
            </button>
          </div>
        </form>
      )}

      {/* Live Joinable Tables */}
      <section
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md items-stretch"
        aria-label="Joinable tables"
      >
        {filteredLobbies.map((table) => {
          const isOpenMic = table.voiceMode === 'open';
          const isOnline = table.id.startsWith('online-');
          const openSlots = Math.max(0, table.playerCount - table.filledSeats.length);

          return (
            <article
              key={table.id}
              className={`h-full p-gutter-lg rounded-lg bg-light-surface-container-lowest border-[1.5px] shadow-[0_2px_0_0_rgba(24,28,31,0.08)] flex flex-col justify-between gap-gutter-md ${
                isOnline ? 'border-light-primary/60' : 'border-light-outline-variant'
              }`}
            >
              <header className="flex items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="font-title text-title-md text-light-on-surface truncate">
                      {table.name}
                    </h2>
                    <span
                      className={`font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-sm shrink-0 ${
                        table.playerCount === 5
                          ? 'bg-seat-purple-tint text-seat-purple'
                          : 'bg-seat-blue-tint text-light-primary'
                      }`}
                    >
                      {table.playerCount}P
                    </span>
                    <span
                      className={`font-label text-[11px] font-semibold px-1.5 py-0.5 rounded-sm shrink-0 ${
                        isOnline
                          ? 'bg-voice-live-tint text-voice-live'
                          : 'bg-light-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      {isOnline ? 'Online' : 'Instant Play'}
                    </span>
                    {table.difficulty && (
                      <span
                        className={`font-label text-[11px] font-semibold px-1.5 py-0.5 rounded-sm border shrink-0 ${DIFFICULTY_META[table.difficulty].badgeClass}`}
                      >
                        {DIFFICULTY_META[table.difficulty].label}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {table.description}
                  </p>
                </div>

                {isOpenMic ? (
                  <span className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-voice-live-tint text-voice-live border-[1.5px] border-voice-live shrink-0 whitespace-nowrap">
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="font-label text-label-sm">Open Mic</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-seat-amber-tint text-seat-amber border-[1.5px] border-seat-amber shrink-0 whitespace-nowrap">
                    <Pointer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="font-label text-label-sm">Push-to-Talk</span>
                  </span>
                )}
              </header>

              <footer className="flex items-center justify-between gap-gutter-md pt-1">
                <div className="flex items-center gap-gutter-sm">
                  <div
                    className="flex items-center gap-1.5"
                    aria-label={`${table.filledSeats.length} of ${table.playerCount} seats filled`}
                  >
                    {table.filledSeats.map((seat) => (
                      <span
                        key={seat}
                        className={`w-3.5 h-3.5 rounded-full ${SEAT_META[seat].bgClass}`}
                      />
                    ))}
                    {Array.from({ length: openSlots }).map((_, i) => (
                      <span
                        key={`open-${i}`}
                        className="w-3.5 h-3.5 rounded-full border-[1.5px] border-dashed border-light-outline-variant"
                      />
                    ))}
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {table.filledSeats.length}/{table.playerCount}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onJoinLobby(table)}
                  className="min-h-[40px] inline-flex items-center justify-center px-gutter-lg py-gutter-sm rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-primary shadow-[0_3px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[2px] active:shadow-none transition-transform whitespace-nowrap cursor-pointer"
                >
                  <span className="font-label text-label-lg">Join Table</span>
                </button>
              </footer>
            </article>
          );
        })}
      </section>
    </div>
  );
}
