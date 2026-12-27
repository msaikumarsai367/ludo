import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { SeatColor } from './types';

export interface RoomChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderHandle: string;
  senderSeat: SeatColor;
  text: string;
  createdAtMs: number;
}

export const QUICK_CHAT_MESSAGES = [
  'Good luck!',
  'Nice roll!',
  'Wait 1 sec',
  'Speak up!',
  'Haha 😂',
  'GG!',
] as const;

function makeMessageId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

export async function sendRoomMessage(params: {
  roomCode: string;
  senderUid: string;
  senderName: string;
  senderHandle: string;
  senderSeat: SeatColor;
  text: string;
}): Promise<boolean> {
  const cleanText = params.text.trim().slice(0, 200);
  if (!cleanText || !params.roomCode || !params.senderUid) return false;

  const messageId = makeMessageId();
  const path = `rooms/${params.roomCode}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'rooms', params.roomCode, 'messages', messageId), {
      senderUid: params.senderUid,
      senderName: (params.senderName.trim() || 'Player').slice(0, 40),
      senderHandle: (params.senderHandle.trim() || '@player').slice(0, 24),
      senderSeat: params.senderSeat,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeRoomMessages(
  roomCode: string,
  onData: (messages: RoomChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `rooms/${roomCode}/messages`;
  const q = query(
    collection(db, 'rooms', roomCode, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: RoomChatMessage[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as {
          senderUid?: string;
          senderName?: string;
          senderHandle?: string;
          senderSeat?: SeatColor;
          text?: string;
          createdAt?: Timestamp | null;
        };
        if (!d.text || !d.senderUid) return;
        list.push({
          id: docSnap.id,
          senderUid: d.senderUid,
          senderName: d.senderName || 'Player',
          senderHandle: d.senderHandle || '@player',
          senderSeat: d.senderSeat || 'blue',
          text: d.text,
          createdAtMs: d.createdAt?.toMillis?.() ?? Date.now(),
        });
      });
      list.reverse();
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else console.warn('Room chat listener error:', error);
    }
  );
}
