import { useEffect } from 'react';
import { AudioLines, Mic, MicOff, ShieldCheck, Volume2, X } from 'lucide-react';
import { SEAT_META } from '../data/assets';
import type { MicStatus } from '../game/voiceEngine';
import { voiceRoomManager, type VoiceRoomSnapshot } from '../game/voiceRoomManager';
import type { PlayerSeat, SeatColor, VoiceSettings } from '../game/types';
import { Avatar } from './Avatar';

interface VoiceClaritySheetProps {
  open: boolean;
  onClose: () => void;
  settings: VoiceSettings;
  onChangeSettings: (next: VoiceSettings) => void;
  micStatus: MicStatus;
  micLevel: number;
  voiceSnap?: VoiceRoomSnapshot;
  onToggleLiveMic: () => void;
  seats: PlayerSeat[];
  onToggleSeatMute: (seat: SeatColor) => void;
}

export function VoiceClaritySheet({
  open,
  onClose,
  settings,
  onChangeSettings,
  micStatus,
  micLevel,
  voiceSnap,
  onToggleLiveMic,
  seats,
  onToggleSeatMute,
}: VoiceClaritySheetProps) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const isMicActive = micStatus === 'live' || micStatus === 'fallback';
  const barCount = 12;

  return (
    <div
      className="fixed inset-0 z-50 bg-dark-surface/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-clarity-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-xl sm:rounded-xl bg-light-surface-container-lowest text-light-on-surface border-[1.5px] border-light-outline-variant shadow-[0_-4px_24px_rgba(0,0,0,0.22)] p-gutter-xl safe-pb flex flex-col gap-gutter-md animate-sheet-up max-h-[88dvh] overflow-y-auto scroll-touch"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-light-outline-variant mx-auto -mt-2 mb-1" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-gutter-sm">
            <span className="w-9 h-9 rounded-DEFAULT bg-voice-live-tint text-voice-live flex items-center justify-center border-[1.5px] border-voice-live">
              <AudioLines className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="voice-clarity-title" className="font-display text-headline-md leading-tight">
                Voice Clarity
              </h2>
              <p className="font-body text-label-sm text-light-on-surface-variant">
                {settings.clarity === 'hd' ? '48 kHz HD · Crisp speech' : '16 kHz Standard · Data saver'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice settings"
            className="w-10 h-10 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Mic Test & Level Meter */}
        <div className="p-gutter-md rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="font-label text-label-sm text-light-on-surface block">
                {micStatus === 'denied'
                  ? 'Microphone blocked'
                  : micStatus === 'live'
                  ? voiceSnap && voiceSnap.connectedPeerUids.length > 0
                    ? `Live with ${voiceSnap.connectedPeerUids.length} ${voiceSnap.connectedPeerUids.length === 1 ? 'friend' : 'friends'} · ${voiceSnap.relayActive ? 'Relay HD' : 'Direct HD'}`
                    : voiceSnap && voiceSnap.totalRemotePeers > 0
                    ? 'Connecting voice to friend...'
                    : 'Live microphone active'
                  : micStatus === 'fallback'
                  ? 'No real mic detected (preview)'
                  : 'Tap Enable Mic to talk live'}
              </span>
              {micStatus === 'denied' && (
                <span className="font-body text-[11px] text-light-error block">
                  Allow microphone access in your browser/app settings and tap Enable Mic.
                </span>
              )}
              {voiceSnap?.error && (
                <span className="font-body text-[11px] text-light-error block">
                  {voiceSnap.error}
                </span>
              )}
              {voiceSnap &&
                (voiceSnap.audioBlocked ||
                  (voiceSnap.totalRemotePeers > 0 &&
                    voiceSnap.connectedPeerUids.length < voiceSnap.totalRemotePeers)) && (
                  <button
                    type="button"
                    onClick={() => voiceRoomManager.reconnectAll()}
                    className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-primary text-white font-label text-[11px] cursor-pointer"
                  >
                    {voiceSnap.audioBlocked ? 'Tap to Hear Room' : 'Reconnect Voice'}
                  </button>
                )}
            </div>
            <button
              type="button"
              onClick={onToggleLiveMic}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-gutter-md py-1 rounded-full font-label text-label-sm border-[1.5px] cursor-pointer whitespace-nowrap shrink-0 ${
                isMicActive
                  ? 'bg-voice-live text-white border-voice-live'
                  : 'bg-light-surface-container-lowest text-light-primary border-light-primary'
              }`}
            >
              {isMicActive ? (
                <>
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stop Mic</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enable Mic</span>
                </>
              )}
            </button>
          </div>

          <div
            className="h-9 px-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant/60 flex items-center justify-between gap-1"
            aria-label="Microphone input level"
          >
            {Array.from({ length: barCount }).map((_, idx) => {
              const threshold = (idx + 1) / barCount;
              const active = isMicActive && micLevel >= threshold * 0.72;
              const hPct = active ? Math.min(100, 32 + Math.round(micLevel * 68)) : 20;
              return (
                <span
                  key={idx}
                  style={{ height: `${hPct}%` }}
                  className={`flex-1 rounded-full transition-[height,background-color] duration-75 ${
                    active
                      ? idx > 9
                        ? 'bg-light-secondary-container'
                        : 'bg-voice-live'
                      : 'bg-light-outline-variant/50'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Clarity Profile Segmented Control */}
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Audio clarity mode
          </span>
          <div className="grid grid-cols-2 p-1 rounded-full bg-light-surface-container border border-light-outline-variant">
            <button
              type="button"
              aria-pressed={settings.clarity === 'hd'}
              onClick={() => onChangeSettings({ ...settings, clarity: 'hd' })}
              className={`min-h-[38px] rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                settings.clarity === 'hd'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant'
              }`}
            >
              HD Voice (48 kHz)
            </button>
            <button
              type="button"
              aria-pressed={settings.clarity === 'standard'}
              onClick={() => onChangeSettings({ ...settings, clarity: 'standard' })}
              className={`min-h-[38px] rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                settings.clarity === 'standard'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant'
              }`}
            >
              Standard (16 kHz)
            </button>
          </div>
        </div>

        {/* Noise Suppression & Echo Cancellation Toggles */}
        <div className="grid grid-cols-2 gap-gutter-sm">
          <button
            type="button"
            aria-pressed={settings.noiseSuppression}
            onClick={() =>
              onChangeSettings({ ...settings, noiseSuppression: !settings.noiseSuppression })
            }
            className={`min-h-[44px] px-gutter-md py-2 rounded-DEFAULT border-[1.5px] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
              settings.noiseSuppression
                ? 'bg-voice-live-tint border-voice-live text-voice-live'
                : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
            }`}
          >
            <span className="font-label text-label-sm leading-tight">Noise Filter</span>
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={settings.echoCancellation}
            onClick={() =>
              onChangeSettings({ ...settings, echoCancellation: !settings.echoCancellation })
            }
            className={`min-h-[44px] px-gutter-md py-2 rounded-DEFAULT border-[1.5px] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
              settings.echoCancellation
                ? 'bg-voice-live-tint border-voice-live text-voice-live'
                : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
            }`}
          >
            <span className="font-label text-label-sm leading-tight">Echo Cancel</span>
            <AudioLines className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {/* Master Output Volume Slider */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-light-on-surface flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-light-primary" aria-hidden="true" />
              Voice &amp; game volume
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {settings.outputVolume}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.outputVolume}
            onChange={(e) =>
              onChangeSettings({ ...settings, outputVolume: Number(e.target.value) })
            }
            className="w-full accent-light-primary h-2 cursor-pointer"
          />
        </label>

        {/* Per-player Quick Mute */}
        <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Players in voice ({seats.filter((s) => !s.isEmpty).length})
          </span>
          <div className="flex flex-col gap-1.5">
            {seats
              .filter((s) => !s.isEmpty)
              .map((s) => {
                const meta = SEAT_META[s.seat];
                return (
                  <div
                    key={s.seat}
                    className="flex items-center justify-between gap-2 py-1"
                  >
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <Avatar src={s.avatarUrl} alt={s.name} seat={s.seat} sizeClass="w-8 h-8" />
                      <div className="min-w-0">
                        <p className="font-label text-label-sm text-light-on-surface truncate">
                          {s.isHuman ? `You (${s.handle})` : s.handle}
                        </p>
                        <p className={`font-body text-[11px] leading-tight ${meta.textClass}`}>
                          {meta.label} · {s.isHost ? 'Host · ' : ''}{s.isMuted ? 'Muted' : s.isSpeaking ? 'Speaking' : 'Live Voice'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSeatMute(s.seat)}
                      aria-label={s.isMuted ? `Unmute ${s.name}` : `Mute ${s.name}`}
                      className={`min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center border cursor-pointer ${
                        s.isMuted
                          ? 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant'
                          : 'bg-voice-live-tint text-voice-live border-voice-live'
                      }`}
                    >
                      {s.isMuted ? (
                        <MicOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Mic className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
