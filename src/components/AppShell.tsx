import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Dices, Globe, Home, LogOut, Mic, Trophy } from 'lucide-react';
import { ASSETS } from '../data/assets';
import type { Screen } from '../game/types';
import { useAuth } from './AuthContext';
import { Avatar } from './Avatar';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeScreen: Exclude<Screen, 'board'>;
  onNavigate: (screen: Screen) => void;
  onQuickCreate: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: Exclude<Screen, 'board'>; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'lobbies', label: 'Lobbies', icon: Globe },
  { id: 'room', label: 'Rooms', icon: Mic },
];

export function AppShell({ activeScreen, onNavigate, onQuickCreate, children }: AppShellProps) {
  const { user, profile, authReady, signOutUser } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 320);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOutUser();
  };

  return (
    <div className="min-h-[100dvh] bg-light-surface text-light-on-surface flex flex-col">
      {/* Top Header — compact on mobile, clean 3-zone top bar on desktop */}
      <header className="sticky top-0 z-30 bg-light-surface/95 backdrop-blur-md border-b border-light-outline-variant/60 md:border-b-[1.5px] safe-pt">
        <div className="max-w-5xl mx-auto px-page-margin md:px-6 h-16 flex items-center justify-between gap-2 md:gap-8">
          {/* Zone 1: Brand mark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-gutter-sm shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-DEFAULT cursor-pointer"
          >
            <div className="w-9 h-9 rounded-DEFAULT bg-light-primary text-light-on-primary flex items-center justify-center shadow-[0_2px_0_0_rgba(0,38,130,0.35)]">
              <Dices className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="font-display text-headline-md text-light-on-surface">LudoVox</span>
          </button>

          {/* Zone 2: Desktop primary navigation */}
          <nav aria-label="Primary desktop" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map(({ id, label }) => {
              const isActive = activeScreen === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onNavigate(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-1.5 font-label text-label-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                  {isActive && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-light-primary" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: PWA Install + Auth Account Chip / Desktop CTA */}
          <div className="flex items-center gap-2 md:gap-3 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            {!authReady ? (
              <div className="w-24 h-8 rounded-full bg-light-surface-container animate-pulse" />
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-gutter-sm px-2.5 md:px-gutter-md py-1 rounded-full bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.06)] hover:bg-light-surface-container-low cursor-pointer max-w-[165px]"
                >
                  <Avatar
                    src={profile?.photoURL || user.photoURL || ASSETS.avatarArjun}
                    alt={profile?.displayName || user.displayName || 'Player'}
                    seat="blue"
                    sizeClass="w-6 h-6 shrink-0"
                    ringWidth="border-2"
                  />
                  <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap truncate">
                    {profile?.handle || `@${(user.displayName || 'player').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`}
                  </span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 p-3 rounded-xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_8px_20px_-4px_rgba(24,28,31,0.18)] flex flex-col gap-2.5 z-50 animate-toast-pop"
                  >
                    <div className="flex items-center gap-2.5 pb-2 border-b border-light-outline-variant">
                      <Avatar
                        src={profile?.photoURL || user.photoURL || ASSETS.avatarArjun}
                        alt={profile?.displayName || user.displayName || 'Player'}
                        seat="blue"
                        sizeClass="w-9 h-9 shrink-0"
                        ringWidth="border-2"
                      />
                      <div className="min-w-0">
                        <p className="font-label text-label-sm text-light-on-surface truncate">
                          {profile?.displayName || user.displayName || 'Player'}
                        </p>
                        <p className="font-body text-[12px] text-light-on-surface-variant truncate">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-seat-blue-tint text-light-primary">
                      <span className="flex items-center gap-1.5 font-label text-label-sm">
                        <Trophy className="w-4 h-4" aria-hidden="true" />
                        Online Record
                      </span>
                      <span className="font-mono text-mono-sm tabular-nums">
                        {profile?.wins ?? 0}W / {profile?.matchesPlayed ?? 0}P
                      </span>
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="w-full min-h-[38px] flex items-center justify-center gap-2 rounded-full bg-light-surface-container-low hover:bg-light-surface-container text-light-on-surface font-label text-label-sm cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <GoogleSignInButton compact label="Sign in" />
            )}

            <button
              type="button"
              onClick={onQuickCreate}
              className="hidden md:inline-flex items-center justify-center px-gutter-lg py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg border-[1.5px] border-light-primary shadow-[0_2px_0_0_rgba(0,38,130,0.35)] hover:bg-light-primary-container active:translate-y-[1px] active:shadow-none transition-transform whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Room
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[430px] md:max-w-5xl mx-auto px-page-margin md:px-6 pt-gutter-lg md:pt-gutter-xl pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-14">
        {children}
      </main>

      {/* Smooth Back-to-Top button when scrolled down */}
      {showTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6 md:right-6 z-40 w-11 h-11 rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-surface-container-lowest shadow-[0_4px_12px_rgba(0,55,176,0.32)] flex items-center justify-center hover:bg-light-primary-container active:scale-95 transition-transform cursor-pointer animate-toast-pop"
        >
          <ArrowUp className="w-5 h-5" aria-hidden="true" />
        </button>
      )}

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-light-surface-container-lowest/95 backdrop-blur-md border-t-[1.5px] border-light-outline-variant px-gutter-lg pt-gutter-sm safe-pb"
      >
        <div className="max-w-[430px] mx-auto grid grid-cols-3 gap-gutter-sm">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeScreen === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-seat-blue-tint text-light-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                <span className="font-label text-label-sm leading-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
