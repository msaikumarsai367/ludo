import type { GameDifficulty, GameMode, LobbyTable, PlayerSeat, SeatColor, VoiceSettings } from '../game/types';

export const ASSETS = {
  avatarArjun: './src/assets/images/avatar_arjun_1798190421282.jpg',
  avatarMaya: './src/assets/images/avatar_maya_1798190421197.jpg',
  avatarKiran: './src/assets/images/avatar_kiran_1798190421245.jpg',
  avatarZara: './src/assets/images/avatar_zara_1798190422442.jpg',
  avatarRohan: './src/assets/images/avatar_rohan_1798190856476.jpg',
  grassTableBg: './src/assets/images/grass_table_bg_1798190422821.jpg',
} as const;

export const SEAT_META: Record<
  SeatColor,
  {
    label: string;
    hex: string;
    tokenFill: string;
    borderClass: string;
    bgClass: string;
    tintClass: string;
    textClass: string;
    triangleHex: string;
  }
> = {
  red: {
    label: 'Red',
    hex: '#B91C1C',
    tokenFill: '#DC2626',
    borderClass: 'border-seat-red',
    bgClass: 'bg-seat-red',
    tintClass: 'bg-seat-red-tint',
    textClass: 'text-seat-red',
    triangleHex: '#B91C1C',
  },
  green: {
    label: 'Green',
    hex: '#15803D',
    tokenFill: '#16A34A',
    borderClass: 'border-seat-green',
    bgClass: 'bg-seat-green',
    tintClass: 'bg-seat-green-tint',
    textClass: 'text-seat-green',
    triangleHex: '#15803D',
  },
  amber: {
    label: 'Amber',
    hex: '#B45309',
    tokenFill: '#EAB308',
    borderClass: 'border-seat-amber',
    bgClass: 'bg-seat-amber',
    tintClass: 'bg-seat-amber-tint',
    textClass: 'text-seat-amber',
    triangleHex: '#D97706',
  },
  blue: {
    label: 'Blue',
    hex: '#1D4ED8',
    tokenFill: '#0284C7',
    borderClass: 'border-seat-blue',
    bgClass: 'bg-seat-blue',
    tintClass: 'bg-seat-blue-tint',
    textClass: 'text-seat-blue',
    triangleHex: '#0284C7',
  },
  purple: {
    label: 'Purple',
    hex: '#7C3AED',
    tokenFill: '#8B5CF6',
    borderClass: 'border-seat-purple',
    bgClass: 'bg-seat-purple',
    tintClass: 'bg-seat-purple-tint',
    textClass: 'text-seat-purple',
    triangleHex: '#7C3AED',
  },
};

export const MODE_LABELS: Record<GameMode, { title: string; subtitle: string; turnSeconds: number }> = {
  classic: {
    title: 'Classic',
    subtitle: 'Talk before rolling · 4 tokens home',
    turnSeconds: 20,
  },
  '2v2': {
    title: '2v2 Team Voice',
    subtitle: 'Blue + Green vs Red + Amber · Shared win',
    turnSeconds: 15,
  },
  quick: {
    title: 'Quick Rush',
    subtitle: 'First 2 tokens home wins · 15s turns',
    turnSeconds: 15,
  },
};

export const DIFFICULTY_ORDER: GameDifficulty[] = ['easy', 'medium', 'hard'];

export const DIFFICULTY_META: Record<
  GameDifficulty,
  {
    label: string;
    shortHint: string;
    turnSeconds: number;
    botRollMs: number;
    botMoveMs: number;
    activeClass: string;
    badgeClass: string;
  }
> = {
  easy: {
    label: 'Easy',
    shortHint: 'Relaxed bots · 30s turns',
    turnSeconds: 30,
    botRollMs: 850,
    botMoveMs: 620,
    activeClass: 'bg-voice-live text-white shadow-[0_1px_0_0_rgba(0,0,0,0.2)]',
    badgeClass: 'bg-voice-live-tint text-voice-live border-voice-live',
  },
  medium: {
    label: 'Medium',
    shortHint: 'Balanced play · 20s turns',
    turnSeconds: 20,
    botRollMs: 620,
    botMoveMs: 460,
    activeClass: 'bg-seat-amber text-white shadow-[0_1px_0_0_rgba(0,0,0,0.2)]',
    badgeClass: 'bg-seat-amber-tint text-seat-amber border-seat-amber',
  },
  hard: {
    label: 'Hard',
    shortHint: 'Smart bots · 15s turns',
    turnSeconds: 15,
    botRollMs: 460,
    botMoveMs: 340,
    activeClass: 'bg-seat-red text-white shadow-[0_1px_0_0_rgba(0,0,0,0.2)]',
    badgeClass: 'bg-seat-red-tint text-seat-red border-seat-red',
  },
};

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  clarity: 'hd',
  noiseSuppression: true,
  echoCancellation: true,
  autoGain: true,
  outputVolume: 85,
};

export const DEFAULT_SEATS: PlayerSeat[] = [
  {
    seat: 'blue',
    name: 'Arjun',
    handle: '@arjun_v',
    avatarUrl: ASSETS.avatarArjun,
    isHuman: true,
    isHost: true,
    isBot: false,
    isEmpty: false,
    isMuted: false,
    isSpeaking: true,
    isReady: true,
    score: 5120,
    captures: 0,
  },
  {
    seat: 'red',
    name: 'Maya',
    handle: '@maya_k',
    avatarUrl: ASSETS.avatarMaya,
    isHuman: false,
    isHost: false,
    isBot: true,
    isEmpty: false,
    isMuted: false,
    isSpeaking: true,
    isReady: true,
    score: 2750,
    captures: 0,
  },
  {
    seat: 'green',
    name: 'Kiran',
    handle: '@kiran_plays',
    avatarUrl: ASSETS.avatarKiran,
    isHuman: false,
    isHost: false,
    isBot: true,
    isEmpty: false,
    isMuted: true,
    isSpeaking: false,
    isReady: true,
    score: 4235,
    captures: 0,
  },
  {
    seat: 'amber',
    name: 'Zara',
    handle: '@zara_m',
    avatarUrl: ASSETS.avatarZara,
    isHuman: false,
    isHost: false,
    isBot: true,
    isEmpty: true,
    isMuted: false,
    isSpeaking: false,
    isReady: false,
    score: 8830,
    captures: 0,
  },
  {
    seat: 'purple',
    name: 'Rohan',
    handle: '@dev_rohan',
    avatarUrl: ASSETS.avatarRohan,
    isHuman: false,
    isHost: false,
    isBot: true,
    isEmpty: true,
    isMuted: false,
    isSpeaking: false,
    isReady: false,
    score: 3690,
    captures: 0,
  },
];

export const INITIAL_LOBBIES: LobbyTable[] = [
  {
    id: 'lobby-1',
    code: 'VOX-842',
    name: 'Midnight Chai Table',
    hostHandle: '@maya_k',
    mode: 'classic',
    modeLabel: '4P Classic',
    playerCount: 4,
    voiceMode: 'open',
    turnSeconds: 20,
    filledSeats: ['red', 'green', 'amber'],
    description: 'Host @maya_k · 4 players · HD Voice',
  },
  {
    id: 'lobby-2',
    code: 'VOX-550',
    name: 'Pentagon Party 5P',
    hostHandle: '@dev_rohan',
    mode: 'classic',
    modeLabel: '5P Classic',
    playerCount: 5,
    voiceMode: 'open',
    turnSeconds: 20,
    filledSeats: ['red', 'green', 'amber', 'purple'],
    description: 'Host @dev_rohan · 5 players · 1 seat open',
  },
  {
    id: 'lobby-3',
    code: 'VOX-319',
    name: '2v2 Squad Blitz',
    hostHandle: '@dev_rohan',
    mode: '2v2',
    modeLabel: '2v2 Blitz',
    playerCount: 4,
    voiceMode: 'ptt',
    turnSeconds: 15,
    filledSeats: ['blue', 'green'],
    description: 'Host @dev_rohan · 15s turn clock',
  },
  {
    id: 'lobby-4',
    code: 'VOX-504',
    name: 'Quick Rush 5P',
    hostHandle: '@zara_m',
    mode: 'quick',
    modeLabel: '5P Rush',
    playerCount: 5,
    voiceMode: 'open',
    turnSeconds: 15,
    filledSeats: ['amber', 'purple', 'red'],
    description: 'Host @zara_m · First 2 home wins',
  },
  {
    id: 'lobby-5',
    code: 'VOX-618',
    name: 'Sunday Chai Club',
    hostHandle: '@kiran_plays',
    mode: 'classic',
    modeLabel: '4P Classic',
    playerCount: 4,
    voiceMode: 'open',
    turnSeconds: 20,
    filledSeats: ['red', 'green'],
    description: 'Host @kiran_plays · Friendly vibes',
  },
  {
    id: 'lobby-6',
    code: 'VOX-209',
    name: 'Quiet Strategy 5P',
    hostHandle: '@sam_dev',
    mode: 'quick',
    modeLabel: '5P Rush',
    playerCount: 5,
    voiceMode: 'ptt',
    turnSeconds: 15,
    filledSeats: ['blue', 'red', 'purple'],
    description: 'Host @sam_dev · Push-to-talk',
  },
];

export const QUICK_REACTIONS = ['Nice Roll!', 'Safe!', 'No 6!', 'GG!'] as const;

export const BOT_LINES: Record<string, string[]> = {
  roll6: ['Oh! A six!', 'Rolling hot today!', 'Out of the yard we go!', 'Watch out now!'],
  capture: ['Oops, back home!', 'Captured! Sorry not sorry!', 'Ooh, what a hit!'],
  safe: ['Safe star!', 'Phew, untouchable!', 'Parked safely.'],
  home: ['One token home!', 'Yes! Inside the finish!', 'Almost there!'],
  waiting: ["Don't roll a 6!", 'Your move, Arjun!', 'Nice game so far!'],
};

export function generateRoomCode(): string {
  const num = Math.floor(100 + Math.random() * 899);
  return `VOX-${num}`;
}
