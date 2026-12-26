export type Screen = 'home' | 'friends' | 'room' | 'board';

export type VoiceMode = 'open' | 'ptt';

export type GameMode = 'classic' | '2v2' | 'quick';

export type GameDifficulty = 'easy' | 'medium' | 'hard';

export type PlayerCount = 4 | 5;

export type SeatColor = 'red' | 'green' | 'amber' | 'blue' | 'purple';

export type VoiceClarityProfile = 'hd' | 'standard';

export interface VoiceSettings {
  clarity: VoiceClarityProfile;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGain: boolean;
  outputVolume: number; // 0..100
}

export interface PlayerSeat {
  seat: SeatColor;
  name: string;
  handle: string;
  avatarUrl: string;
  isHuman: boolean;
  isHost: boolean;
  isBot: boolean;
  isEmpty: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  isReady: boolean;
  score: number;
  captures: number;
}

export interface RoomConfig {
  code: string;
  name: string;
  mode: GameMode;
  playerCount: PlayerCount;
  voiceMode: VoiceMode;
  difficulty: GameDifficulty;
  turnSeconds: number;
  seats: PlayerSeat[];
}

export interface LobbyTable {
  id: string;
  code: string;
  name: string;
  hostHandle: string;
  mode: GameMode;
  modeLabel: string;
  playerCount: PlayerCount;
  voiceMode: VoiceMode;
  difficulty?: GameDifficulty;
  turnSeconds: number;
  filledSeats: SeatColor[];
  description: string;
}

export interface TokenState {
  id: string;
  seat: SeatColor;
  index: number; // 0..3
  /**
   * -1 = in yard
   * 0..(outerLength - 2) = steps along outer track relative to seat start
   * homeStretchStart..(finalStep - 1) = colored home stretch cells (5 boxes)
   * finalStep = finished inside center home polygon
   */
  step: number;
}

export type TurnPhase = 'ROLL' | 'MOVE' | 'ANIMATING' | 'GAME_OVER';

export interface LudoGameState {
  playerCount: PlayerCount;
  outerLength: number;
  homeStretchStart: number;
  finalStep: number;
  tokens: Record<SeatColor, TokenState[]>;
  turnOrder: SeatColor[];
  currentTurn: SeatColor;
  diceValue: number;
  hasRolled: boolean;
  consecutiveSixes: number;
  phase: TurnPhase;
  legalTokenIds: string[];
  winner: SeatColor | null;
  winningTeam: SeatColor[] | null;
  mode: GameMode;
  targetHomeToWin: number;
  captures: Record<SeatColor, number>;
  scores: Record<SeatColor, number>;
  rollsCount: number;
  lastEvent: string;
  lastCaptureSeat: SeatColor | null;
}

export interface VoiceToast {
  id: number;
  speaker: string;
  seat?: SeatColor;
  text: string;
}
