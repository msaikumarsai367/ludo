export interface InvitePayload {
  code: string;
  roomName: string;
  playerCount: number;
  modeTitle: string;
  hostHandle?: string;
}

/**
 * Extracts a valid LudoVox room code from a raw input string,
 * full invite URL (?room=VOX-842), or pasted WhatsApp message.
 */
export function extractRoomCode(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;

  // 1. Check ?room=... query param in pasted URLs or WhatsApp messages
  const urlMatch = input.match(/[?&]room=([A-Za-z0-9-]{3,12})/i);
  if (urlMatch?.[1]) {
    return urlMatch[1].toUpperCase();
  }

  // 2. Check explicit VOX-XXX pattern anywhere in pasted text
  const voxMatch = input.match(/\b(VOX)[-\s]?([A-Z0-9]{3,8})\b/i);
  if (voxMatch) {
    return `${voxMatch[1].toUpperCase()}-${voxMatch[2].toUpperCase()}`;
  }

  // 3. Fallback: direct code typed with optional spaces
  const cleaned = input.toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length >= 3 && cleaned.length <= 12) {
    return cleaned;
  }

  return null;
}

export function buildInviteUrl(code: string): string {
  const safeCode = encodeURIComponent(code.trim().toUpperCase());
  if (typeof window !== 'undefined' && window.location?.origin) {
    const pathname = window.location.pathname || '/';
    return `${window.location.origin}${pathname}?room=${safeCode}`;
  }
  return `https://ludovox.app/?room=${safeCode}`;
}

export function buildInviteMessage(payload: InvitePayload): string {
  const link = buildInviteUrl(payload.code);
  const hostLine = payload.hostHandle ? `Host: ${payload.hostHandle}\n` : '';
  return [
    `Join my LudoVox ${payload.playerCount}P ${payload.modeTitle} match!`,
    `Table: ${payload.roomName}`,
    `${hostLine}Join Code: ${payload.code}`,
    `Tap to join from anywhere in India (HD voice):`,
    link,
  ].join('\n');
}

export function buildWhatsAppHref(payload: InvitePayload): string {
  const text = buildInviteMessage(payload);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function canNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function shareNativeInvite(payload: InvitePayload): Promise<boolean> {
  if (!canNativeShare()) return false;
  try {
    await navigator.share({
      title: `Join ${payload.roomName} on LudoVox`,
      text: buildInviteMessage(payload),
      url: buildInviteUrl(payload.code),
    });
    return true;
  } catch {
    return false;
  }
}
