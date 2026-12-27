import { useEffect, useState } from 'react';
import { Check, Copy, Mic, MicOff, ShieldCheck, X } from 'lucide-react';
import type { MicStatus } from '../game/voiceEngine';
import { copyTextSafe } from '../utils/invite';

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
  const [copiedLink, setCopiedLink] = useState(false);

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
  const isAndroid = /android/i.test(navigator.userAgent);
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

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

  const handleCopyLink = async () => {
    await copyTextSafe(window.location.href);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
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
        className="w-full max-w-sm rounded-xl bg-light-surface-container-lowest text-light-on-surface border-2 border-light-primary/30 shadow-[0_10px_28px_rgba(0,0,0,0.28)] p-gutter-xl flex flex-col gap-gutter-md animate-sheet-up max-h-[90dvh] overflow-y-auto"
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
                  ? 'Unblock mic in 10 seconds'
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

        {isDenied ? (
          <div className="p-3 rounded-lg bg-seat-red-tint/75 border border-seat-red/40 flex flex-col gap-2 text-[13px] leading-snug text-light-on-surface">
            <p className="font-label text-label-sm text-seat-red">
              Why it says blocked: Chrome remembers &ldquo;Block&rdquo; and won&rsquo;t re-ask until you unlock it once.
            </p>
            {isIOS ? (
              <ol className="list-decimal pl-4 space-y-1 font-body">
                <li>Open iPhone <strong>Settings → Safari → Microphone → Allow</strong> (or tap <strong>aA</strong> in Safari address bar → Website Settings).</li>
                <li>Return to LudoVox and tap <strong>Try Again</strong>.</li>
              </ol>
            ) : (
              <ol className="list-decimal pl-4 space-y-1 font-body">
                <li>Open phone <strong>Settings → Apps → {isAndroid ? 'Chrome' : 'Browser'} → Permissions → Microphone → Allow</strong>.</li>
                <li>In Chrome, tap the <strong>tune/lock icon</strong> next to the link → <strong>Permissions → Microphone → Reset / Allow</strong>.</li>
                <li>Come back here — LudoVox will turn the mic ON automatically!</li>
              </ol>
            )}
          </div>
        ) : (
          <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
            Tap <strong>Allow Microphone</strong> below so Android/iPhone shows the permission popup once. Then everyone in your room (including the host) can speak live with crisp clarity.
          </p>
        )}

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

          {isDenied && (
            <button
              type="button"
              onClick={() => {
                handleCopyLink().catch(() => {});
              }}
              className="min-h-[40px] w-full rounded-full bg-seat-blue-tint text-light-primary border border-seat-blue font-label text-label-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedLink ? 'Link copied — paste in Chrome!' : 'Copy link to open in Chrome'}</span>
            </button>
          )}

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
