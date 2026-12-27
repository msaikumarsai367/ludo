import { useEffect, useState } from 'react';
import { Mic, MicOff, ShieldCheck, X } from 'lucide-react';
import type { MicStatus } from '../game/voiceEngine';

interface MicPermissionPromptProps {
  open: boolean;
  micStatus: MicStatus;
  justInstalled: boolean;
  onAllow: () => Promise<MicStatus>;
  onClose: () => void;
}

export function MicPermissionPrompt({
  open,
  micStatus,
  justInstalled,
  onAllow,
  onClose,
}: MicPermissionPromptProps) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const isDenied = micStatus === 'denied';
  const isLive = micStatus === 'live';

  const handleAllow = async () => {
    setBusy(true);
    try {
      const status = await onAllow();
      if (status === 'live' || status === 'fallback') {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-dark-surface/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mic-prompt-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl bg-light-surface-container-lowest text-light-on-surface border-2 border-light-primary/30 shadow-[0_10px_28px_rgba(0,0,0,0.28)] p-gutter-xl flex flex-col gap-gutter-md animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-gutter-sm">
            <span
              className={`w-12 h-12 rounded-full flex items-center justify-center border-2 shrink-0 ${
                isDenied
                  ? 'bg-seat-red-tint text-seat-red border-seat-red'
                  : 'bg-voice-live-tint text-voice-live border-voice-live'
              }`}
            >
              {isDenied ? (
                <MicOff className="w-6 h-6" aria-hidden="true" />
              ) : (
                <Mic className="w-6 h-6" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 id="mic-prompt-title" className="font-display text-headline-md leading-tight">
                {justInstalled ? 'App Installed! Enable Voice' : 'Allow Live Voice Mic'}
              </h2>
              <p className="font-label text-label-sm text-light-on-surface-variant">
                {isLive
                  ? 'Microphone ready for clear voice chat'
                  : isDenied
                  ? 'Microphone access is blocked'
                  : 'Needed to talk with friends in game'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close microphone prompt"
            className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
          {isDenied
            ? 'Open your browser or app settings → Permissions → Microphone → Allow, then tap Try Again below so your friends can hear you clearly.'
            : 'Allow microphone permission once so you and everyone in your room (including the host) can speak live with crisp HD clarity during every match.'}
        </p>

        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-voice-live-tint/70 border border-voice-live/40 text-voice-live">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-label text-[12px]">
            Audio is only shared live inside your private game room. You can mute anytime.
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              handleAllow().catch(() => {});
            }}
            className="min-h-[48px] w-full rounded-full bg-voice-live text-white font-label text-label-lg border-[1.5px] border-voice-live shadow-[0_3px_0_0_rgba(12,115,61,0.35)] hover:brightness-105 active:translate-y-[1px] active:shadow-none transition-transform cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Requesting permission...' : isDenied ? 'Try Again' : 'Allow Microphone'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] w-full rounded-full bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm border border-light-outline-variant hover:bg-light-surface-container cursor-pointer"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
