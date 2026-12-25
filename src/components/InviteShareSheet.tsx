import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Plus, Share2, X } from 'lucide-react';
import {
  buildInviteUrl,
  buildWhatsAppHref,
  canNativeShare,
  copyTextSafe,
  shareNativeInvite,
  type InvitePayload,
} from '../utils/invite';
import { GoogleSignInButton } from './GoogleSignInButton';

export function WhatsAppIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.87 9.87 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm5.82 14.08c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.93-4.37-.15-.19-1.18-1.57-1.18-3 0-1.42.74-2.12 1.01-2.41.26-.29.58-.36.77-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.59.82 2.02.9 2.17.07.15.12.32.02.51-.1.19-.15.32-.29.49-.15.17-.3.38-.43.51-.15.15-.3.3-.13.59.17.29.75 1.24 1.62 2.01 1.11.99 2.05 1.3 2.34 1.44.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.15.26.1 1.69.8 1.98.94.29.15.48.22.55.34.08.13.08.73-.16 1.41z" />
    </svg>
  );
}

interface InviteShareSheetProps {
  open: boolean;
  onClose: () => void;
  payload: InvitePayload;
  isOnline: boolean;
  onFillOpenSeat?: () => void;
  openSeatName?: string;
}

export function InviteShareSheet({
  open,
  onClose,
  payload,
  isOnline,
  onFillOpenSeat,
  openSeatName,
}: InviteShareSheetProps) {
  const [copiedCode, setCopiedCode] = useState(false);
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

  const inviteUrl = buildInviteUrl(payload.code);
  const whatsappHref = buildWhatsAppHref(payload);
  const showNative = canNativeShare();

  const handleCopyCode = async () => {
    await copyTextSafe(payload.code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyLink = async () => {
    await copyTextSafe(inviteUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleNativeShare = async () => {
    await shareNativeInvite(payload);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-dark-surface/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-t-xl sm:rounded-xl bg-light-surface-container-lowest text-light-on-surface border-[1.5px] border-light-outline-variant shadow-[0_-4px_24px_rgba(0,0,0,0.22)] p-gutter-xl safe-pb flex flex-col gap-gutter-md animate-sheet-up max-h-[88dvh] overflow-y-auto scroll-touch"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-light-outline-variant mx-auto -mt-2 mb-1" />

        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 id="invite-sheet-title" className="font-display text-headline-md text-light-on-surface">
              Invite Friends
            </h3>
            <p className="font-body text-label-sm text-light-on-surface-variant">
              Works anywhere in India with link or join code
            </p>
          </div>
          <button
            type="button"
            aria-label="Close invite dialog"
            onClick={onClose}
            className="w-10 h-10 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warn clearly if room is local-only */}
        {!isOnline && (
          <div className="p-3 rounded-lg bg-seat-amber-tint border border-seat-amber/50 flex flex-col gap-2">
            <p className="font-body text-label-sm text-light-on-surface">
              Sign in with Google so friends in other cities can join this online room live.
            </p>
            <GoogleSignInButton compact label="Sign in with Google" />
          </div>
        )}

        {/* Primary WhatsApp Invite Action */}
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-gutter-lg rounded-full bg-[#1FAF54] text-white border-[1.5px] border-[#168A41] shadow-[0_3px_0_0_rgba(22,138,65,0.45)] hover:brightness-105 active:translate-y-[1px] active:shadow-none transition-transform font-label text-label-lg"
        >
          <WhatsAppIcon className="w-5 h-5 shrink-0" />
          <span>Invite on WhatsApp</span>
        </a>

        {/* Join Code Box */}
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Join Code
          </span>
          <div className="flex items-center justify-between gap-2 p-gutter-md rounded-lg bg-seat-blue-tint border-[1.5px] border-seat-blue">
            <span className="font-mono text-headline-md text-light-primary tabular-nums tracking-wider">
              {payload.code}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-gutter-md py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
            >
              {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
            </button>
          </div>
        </div>

        {/* Direct Join Link Preview */}
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Direct Join Link
          </span>
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
            <Link2 className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
            <span className="font-mono text-[12px] text-light-on-surface truncate flex-1 select-all">
              {inviteUrl}
            </span>
          </div>
        </div>

        {/* Copy Link / Native Share / Fill Open Seat */}
        <div className="flex flex-col gap-gutter-sm">
          <button
            type="button"
            onClick={handleCopyLink}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-gutter-sm rounded-full bg-light-surface-container-low text-light-on-surface border-[1.5px] border-light-outline-variant hover:bg-light-surface-container font-label text-label-lg cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-4 h-4 text-voice-live" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{copiedLink ? 'Join Link Copied!' : 'Copy Join Link'}</span>
          </button>

          {showNative && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-gutter-sm rounded-full bg-light-surface-container-lowest text-light-primary border-[1.5px] border-light-primary hover:bg-seat-blue-tint font-label text-label-lg cursor-pointer"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span>Share via SMS / Other Apps</span>
            </button>
          )}

          {onFillOpenSeat && openSeatName && (
            <button
              type="button"
              onClick={() => {
                onFillOpenSeat();
                onClose();
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-gutter-sm rounded-full bg-seat-amber-tint text-seat-amber border-[1.5px] border-seat-amber font-label text-label-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Fill Open Seat ({openSeatName} bot)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
