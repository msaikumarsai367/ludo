import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { SEAT_META } from '../data/assets';
import { QUICK_CHAT_MESSAGES, type RoomChatMessage } from '../game/roomChatService';
import type { SeatColor } from '../game/types';

interface GameChatSheetProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  myUid?: string;
  mySeat: SeatColor;
  messages: RoomChatMessage[];
  onSendMessage: (text: string) => Promise<void> | void;
}

function formatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function GameChatSheet({
  open,
  onClose,
  roomCode,
  myUid,
  mySeat,
  messages,
  onSendMessage,
}: GameChatSheetProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const submitText = async (raw: string) => {
    const clean = raw.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      await onSendMessage(clean.slice(0, 200));
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitText(draft).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-dark-surface/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-chat-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-[72dvh] sm:h-[520px] rounded-t-xl sm:rounded-xl bg-light-surface-container-lowest text-light-on-surface border-[1.5px] border-light-outline-variant shadow-[0_-6px_24px_rgba(0,0,0,0.28)] flex flex-col overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-9 h-9 rounded-full bg-seat-blue-tint text-light-primary flex items-center justify-center border-[1.5px] border-seat-blue shrink-0">
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="room-chat-title" className="font-display text-title-md leading-tight truncate">
                Room Chat
              </h2>
              <p className="font-label text-[11px] text-light-on-surface-variant truncate">
                Everyone in {roomCode} sees every message live
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room chat"
            className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto scroll-touch px-gutter-lg py-gutter-md flex flex-col gap-2.5 bg-light-surface">
          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-8 text-light-on-surface-variant">
              <MessageSquare className="w-8 h-8 opacity-40" aria-hidden="true" />
              <p className="font-label text-label-sm">No messages yet</p>
              <p className="font-body text-[12px]">
                Send a message or quick tap below — all members see it live.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = myUid ? msg.senderUid === myUid : msg.senderSeat === mySeat;
              const meta = SEAT_META[msg.senderSeat] ?? SEAT_META.blue;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[85%] ${
                    isMine ? 'self-end items-end' : 'self-start items-start'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5 px-1">
                    <span className={`w-2 h-2 rounded-full ${meta.bgClass}`} aria-hidden="true" />
                    <span className="font-label text-[11px] text-light-on-surface-variant">
                      {isMine ? 'You' : msg.senderHandle}
                    </span>
                    <span className="font-mono text-[10px] text-light-on-surface-variant/75 tabular-nums">
                      {formatTime(msg.createdAtMs)}
                    </span>
                  </div>
                  <div
                    className={`px-3 py-2 rounded-2xl text-[14px] leading-snug break-words border ${
                      isMine
                        ? 'bg-light-primary text-white border-light-primary rounded-tr-sm'
                        : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant rounded-tl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick Reply Chips */}
        <div className="px-gutter-md py-2 border-t border-light-outline-variant/70 bg-light-surface-container-low flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {QUICK_CHAT_MESSAGES.map((text) => (
            <button
              key={text}
              type="button"
              disabled={sending}
              onClick={() => {
                submitText(text).catch(() => {});
              }}
              className="shrink-0 min-h-[30px] px-2.5 py-1 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-[12px] hover:border-light-primary hover:text-light-primary cursor-pointer whitespace-nowrap active:scale-95 transition"
            >
              {text}
            </button>
          ))}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-gutter-md safe-pb bg-light-surface-container-lowest border-t border-light-outline-variant flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, 200))}
            placeholder="Message everyone in room..."
            maxLength={200}
            className="flex-1 min-h-[42px] px-3.5 rounded-full bg-light-surface-container-low border-[1.5px] border-light-outline-variant focus:border-light-primary focus:outline-none font-body text-[14px] text-light-on-surface placeholder:text-light-on-surface-variant/70"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="Send message"
            className="min-h-[42px] min-w-[42px] rounded-full bg-light-primary text-white flex items-center justify-center shadow-[0_2px_0_0_rgba(0,38,130,0.3)] hover:bg-light-primary-container active:translate-y-[1px] disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
