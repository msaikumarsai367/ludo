import type { GameDifficulty, GameMode, LudoGameState, PlayerCount, SeatColor, TokenState } from './types';

export const TURN_ORDER_4P: SeatColor[] = ['blue', 'red', 'green', 'amber'];
export const TURN_ORDER_5P: SeatColor[] = ['blue', 'red', 'green', 'amber', 'purple'];

export function getTurnOrder(playerCount: PlayerCount): SeatColor[] {
  return playerCount === 5 ? TURN_ORDER_5P : TURN_ORDER_4P;
}

// 4-Player 15x15 classic outer track (52 cells)
export const OUTER_TRACK_4P: ReadonlyArray<[number, number]> = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];

// Export legacy alias for 4P grid rendering
export const OUTER_TRACK = OUTER_TRACK_4P;

export const START_INDEX_4P: Record<Exclude<SeatColor, 'purple'>, number> = {
  red: 0,
  green: 13,
  amber: 26,
  blue: 39,
};

// 5-Player pentagon sector order (clockwise from top)
export const PENTAGON_SECTORS: ReadonlyArray<SeatColor> = [
  'green', // sector 0 (top -90°)
  'amber', // sector 1 (upper-right -18°)
  'purple', // sector 2 (lower-right 54°)
  'blue', // sector 3 (bottom-left 126°)
  'red', // sector 4 (upper-left 198°)
];

export const START_INDEX_5P: Record<SeatColor, number> = {
  green: 0 * 13 + 8, // 8
  amber: 1 * 13 + 8, // 21
  purple: 2 * 13 + 8, // 34
  blue: 3 * 13 + 8, // 47
  red: 4 * 13 + 8, // 60
};

export function getBoardDims(playerCount: PlayerCount) {
  if (playerCount === 5) {
    return { outerLength: 65, homeStretchStart: 64, finalStep: 69 };
  }
  return { outerLength: 52, homeStretchStart: 51, finalStep: 56 };
}

export function getStartIndex(seat: SeatColor, playerCount: PlayerCount): number {
  if (playerCount === 5) return START_INDEX_5P[seat];
  return START_INDEX_4P[seat as Exclude<SeatColor, 'purple'>] ?? 0;
}

export const HOME_STRETCH_4P: Record<Exclude<SeatColor, 'purple'>, ReadonlyArray<[number, number]>> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  amber: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const SAFE_TRACK_INDICES_4P = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const SAFE_TRACK_INDICES_5P = new Set<number>([
  0 * 13 + 3, 0 * 13 + 8,
  1 * 13 + 3, 1 * 13 + 8,
  2 * 13 + 3, 2 * 13 + 8,
  3 * 13 + 3, 3 * 13 + 8,
  4 * 13 + 3, 4 * 13 + 8,
]);

export const SAFE_COORDS = new Set<string>(
  Array.from(SAFE_TRACK_INDICES_4P).map((i) => `${OUTER_TRACK_4P[i][0]},${OUTER_TRACK_4P[i][1]}`)
);

export function getSafeSet(playerCount: PlayerCount): Set<number> {
  return playerCount === 5 ? SAFE_TRACK_INDICES_5P : SAFE_TRACK_INDICES_4P;
}

export function getTokenTrackIndex(
  seat: SeatColor,
  step: number,
  playerCount: PlayerCount = 4
): number | null {
  const { outerLength, homeStretchStart } = getBoardDims(playerCount);
  if (step < 0 || step >= homeStretchStart) return null;
  return (getStartIndex(seat, playerCount) + step) % outerLength;
}

export function getTokenCoord4P(token: TokenState): [number, number] | null {
  if (token.step < 0 || token.step >= 56) return null;
  if (token.step <= 50) {
    const idx = getTokenTrackIndex(token.seat, token.step, 4)!;
    return OUTER_TRACK_4P[idx];
  }
  const stretchIdx = token.step - 51;
  const seatKey = token.seat as Exclude<SeatColor, 'purple'>;
  return HOME_STRETCH_4P[seatKey]?.[stretchIdx] ?? null;
}

export function getLegalTokenIds(
  tokens: Record<SeatColor, TokenState[]>,
  seat: SeatColor,
  diceValue: number,
  finalStep = 56
): string[] {
  const seatTokens = tokens[seat] ?? [];
  const legal: string[] = [];

  for (const t of seatTokens) {
    if (t.step === finalStep) continue;
    if (t.step === -1) {
      if (diceValue === 6) {
        legal.push(t.id);
      }
    } else if (t.step + diceValue <= finalStep) {
      legal.push(t.id);
    }
  }
  return legal;
}

function makeTokensForSeat(seat: SeatColor, steps: [number, number, number, number]): TokenState[] {
  return steps.map((step, index) => ({
    id: `${seat}-${index}`,
    seat,
    index,
    step,
  }));
}

export function createInitialGameState(
  mode: GameMode,
  preset: 'fresh' | 'midmatch' = 'fresh',
  playerCount: PlayerCount = 4
): LudoGameState {
  const effectiveMode: GameMode = playerCount === 5 && mode === '2v2' ? 'classic' : mode;
  const dims = getBoardDims(playerCount);
  const turnOrder = [...getTurnOrder(playerCount)];
  const targetHomeToWin = effectiveMode === 'quick' ? 2 : 4;

  const isMid4P = playerCount === 4 && preset === 'midmatch';

  const tokens: Record<SeatColor, TokenState[]> = isMid4P
    ? {
        red: makeTokensForSeat('red', [11, -1, -1, -1]),
        green: makeTokensForSeat('green', [8, -1, -1, -1]),
        blue: makeTokensForSeat('blue', [15, 0, -1, -1]),
        amber: makeTokensForSeat('amber', [10, -1, -1, -1]),
        purple: makeTokensForSeat('purple', [-1, -1, -1, -1]),
      }
    : effectiveMode === 'quick' || (playerCount === 5 && preset === 'midmatch')
    ? {
        red: makeTokensForSeat('red', [0, -1, -1, -1]),
        green: makeTokensForSeat('green', [0, -1, -1, -1]),
        blue: makeTokensForSeat('blue', [0, -1, -1, -1]),
        amber: makeTokensForSeat('amber', [0, -1, -1, -1]),
        purple: makeTokensForSeat('purple', [0, -1, -1, -1]),
      }
    : {
        red: makeTokensForSeat('red', [-1, -1, -1, -1]),
        green: makeTokensForSeat('green', [-1, -1, -1, -1]),
        blue: makeTokensForSeat('blue', [-1, -1, -1, -1]),
        amber: makeTokensForSeat('amber', [-1, -1, -1, -1]),
        purple: makeTokensForSeat('purple', [-1, -1, -1, -1]),
      };

  return {
    playerCount,
    outerLength: dims.outerLength,
    homeStretchStart: dims.homeStretchStart,
    finalStep: dims.finalStep,
    tokens,
    turnOrder,
    currentTurn: 'blue',
    diceValue: 6,
    hasRolled: false,
    consecutiveSixes: 0,
    phase: 'ROLL',
    legalTokenIds: [],
    winner: null,
    winningTeam: null,
    mode: effectiveMode,
    targetHomeToWin,
    captures: { red: 0, green: 0, amber: 0, blue: 0, purple: 0 },
    scores: { red: 2750, green: 4235, amber: 8830, blue: 5120, purple: 3690 },
    rollsCount: 0,
    lastEvent: isMid4P
      ? `Maya: "Don't roll a 6!"`
      : playerCount === 5
      ? '5-Player Pentagon live! Your turn.'
      : effectiveMode === 'quick'
      ? 'Quick Rush: first 2 tokens home wins!'
      : effectiveMode === '2v2'
      ? '2v2 Team Voice: Blue + Green vs Red + Amber'
      : 'Your turn — roll the dice!',
    lastCaptureSeat: null,
  };
}

export function rollDiceValue(state: LudoGameState): number {
  const val = Math.floor(Math.random() * 6) + 1;
  if (state.consecutiveSixes >= 2 && val === 6) {
    return Math.floor(Math.random() * 5) + 1;
  }
  return val;
}

export function getNextTurn(current: SeatColor, turnOrder: SeatColor[]): SeatColor {
  const idx = turnOrder.indexOf(current);
  return turnOrder[(idx + 1) % turnOrder.length];
}

export function isTeammate(a: SeatColor, b: SeatColor, mode: GameMode): boolean {
  if (mode !== '2v2') return a === b;
  return (a === 'blue' || a === 'green') === (b === 'blue' || b === 'green');
}

export function getTeam(seat: SeatColor): SeatColor[] {
  return seat === 'blue' || seat === 'green' ? ['blue', 'green'] : ['red', 'amber'];
}

export function countFinished(
  tokens: Record<SeatColor, TokenState[]>,
  seat: SeatColor,
  finalStep = 56
): number {
  return (tokens[seat] ?? []).filter((t) => t.step === finalStep).length;
}

export function cloneTokens(
  tokens: Record<SeatColor, TokenState[]>
): Record<SeatColor, TokenState[]> {
  return {
    red: tokens.red.map((t) => ({ ...t })),
    green: tokens.green.map((t) => ({ ...t })),
    amber: tokens.amber.map((t) => ({ ...t })),
    blue: tokens.blue.map((t) => ({ ...t })),
    purple: tokens.purple.map((t) => ({ ...t })),
  };
}

export interface MoveResolution {
  nextState: LudoGameState;
  exitedYard: boolean;
  capturedSeat: SeatColor | null;
  landedSafe: boolean;
  reachedHome: boolean;
  extraTurn: boolean;
  didWin: boolean;
}

/**
 * Resolves the end of a move AFTER the coin finishes hopping box-by-box
 * onto its target step (`tokens` already reflects the new step).
 */
export function finalizeTokenMove(
  baseState: LudoGameState,
  movedTokens: Record<SeatColor, TokenState[]>,
  tokenId: string,
  exitedYard: boolean
): MoveResolution {
  const seat = baseState.currentTurn;
  const dice = baseState.diceValue;
  const safeSet = getSafeSet(baseState.playerCount);
  const tokensCopy = cloneTokens(movedTokens);
  const target = tokensCopy[seat].find((t) => t.id === tokenId);

  if (!target) {
    return {
      nextState: baseState,
      exitedYard: false,
      capturedSeat: null,
      landedSafe: false,
      reachedHome: false,
      extraTurn: false,
      didWin: false,
    };
  }

  let capturedSeat: SeatColor | null = null;
  let landedSafe = exitedYard;
  let reachedHome = false;

  const scoreDelta = exitedYard ? 60 : dice * 15;
  const nextScores = { ...baseState.scores, [seat]: baseState.scores[seat] + scoreDelta };
  const nextCaptures = { ...baseState.captures };

  if (target.step === baseState.finalStep) {
    reachedHome = true;
    nextScores[seat] += 300;
  } else if (target.step >= 0 && target.step < baseState.homeStretchStart) {
    const destTrackIdx = getTokenTrackIndex(seat, target.step, baseState.playerCount);
    if (destTrackIdx !== null) {
      if (safeSet.has(destTrackIdx)) {
        landedSafe = true;
      } else {
        for (const otherSeat of baseState.turnOrder) {
          if (isTeammate(seat, otherSeat, baseState.mode)) continue;
          const oppAtCell = tokensCopy[otherSeat].filter(
            (ot) =>
              getTokenTrackIndex(otherSeat, ot.step, baseState.playerCount) === destTrackIdx
          );
          if (oppAtCell.length === 1) {
            oppAtCell[0].step = -1;
            capturedSeat = otherSeat;
            nextCaptures[seat] += 1;
            nextScores[seat] += 250;
          }
        }
      }
    }
  }

  let didWin = false;
  let winner: SeatColor | null = null;
  let winningTeam: SeatColor[] | null = null;

  if (baseState.mode === '2v2') {
    const team = getTeam(seat);
    const totalHome =
      countFinished(tokensCopy, team[0], baseState.finalStep) +
      countFinished(tokensCopy, team[1], baseState.finalStep);
    if (totalHome >= 4) {
      didWin = true;
      winner = seat;
      winningTeam = team;
    }
  } else {
    const homeCount = countFinished(tokensCopy, seat, baseState.finalStep);
    if (homeCount >= baseState.targetHomeToWin) {
      didWin = true;
      winner = seat;
    }
  }

  const extraTurn = !didWin && (dice === 6 || capturedSeat !== null || reachedHome);
  const nextTurn = extraTurn ? seat : getNextTurn(seat, baseState.turnOrder);
  const nextConsecutiveSixes = dice === 6 && extraTurn ? baseState.consecutiveSixes + 1 : 0;

  let eventText = `${seat} moved ${dice}`;
  if (didWin) {
    eventText =
      baseState.mode === '2v2'
        ? `Team ${getTeam(seat).join(' + ')} wins!`
        : `${seat} wins the table!`;
  } else if (capturedSeat) {
    eventText = `Captured ${capturedSeat}! Roll again!`;
  } else if (reachedHome) {
    eventText = `Token home! Bonus roll!`;
  } else if (exitedYard) {
    eventText = `Out of yard! Roll again!`;
  } else if (landedSafe) {
    eventText = `Landed on a safe star!`;
  } else if (dice === 6) {
    eventText = `Rolled a 6 — bonus turn!`;
  }

  return {
    nextState: {
      ...baseState,
      tokens: tokensCopy,
      currentTurn: nextTurn,
      hasRolled: false,
      consecutiveSixes: nextConsecutiveSixes,
      phase: didWin ? 'GAME_OVER' : 'ROLL',
      legalTokenIds: [],
      winner,
      winningTeam,
      captures: nextCaptures,
      scores: nextScores,
      lastEvent: eventText,
      lastCaptureSeat: capturedSeat,
    },
    exitedYard,
    capturedSeat,
    landedSafe,
    reachedHome,
    extraTurn,
    didWin,
  };
}

function isCellThreatened(
  state: LudoGameState,
  seat: SeatColor,
  trackIdx: number,
  safeSet: Set<number>
): boolean {
  if (safeSet.has(trackIdx)) return false;
  const outer = state.outerLength;
  for (const other of state.turnOrder) {
    if (isTeammate(seat, other, state.mode)) continue;
    for (const ot of state.tokens[other]) {
      if (ot.step < 0 || ot.step >= state.homeStretchStart) continue;
      const oppIdx = getTokenTrackIndex(other, ot.step, state.playerCount);
      if (oppIdx === null) continue;
      const dist = (trackIdx - oppIdx + outer) % outer;
      if (dist >= 1 && dist <= 6) {
        return true;
      }
    }
  }
  return false;
}

export function chooseBestBotMove(
  state: LudoGameState,
  difficulty: GameDifficulty = 'medium'
): string | null {
  const seat = state.currentTurn;
  const legal = state.legalTokenIds;
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  // Easy: relaxed, beginner-friendly bots that often pick a casual move
  if (difficulty === 'easy' && Math.random() < 0.55) {
    return legal[Math.floor(Math.random() * legal.length)];
  }

  const dice = state.diceValue;
  const safeSet = getSafeSet(state.playerCount);
  let bestId = legal[0];
  let bestScore = -9999;

  for (const id of legal) {
    const token = state.tokens[seat].find((t) => t.id === id)!;
    let priority = 0;

    if (token.step === -1) {
      priority += difficulty === 'hard' ? 110 : difficulty === 'easy' ? 40 : 65;
    } else {
      const nextStep = token.step + dice;
      const curIdx =
        token.step < state.homeStretchStart
          ? getTokenTrackIndex(seat, token.step, state.playerCount)
          : null;
      const wasThreatened =
        curIdx !== null ? isCellThreatened(state, seat, curIdx, safeSet) : false;

      if (nextStep === state.finalStep) {
        priority += difficulty === 'hard' ? 1500 : 1000;
      } else if (nextStep >= state.homeStretchStart) {
        priority += (difficulty === 'hard' ? 240 : 120) + nextStep;
      } else {
        const destIdx = getTokenTrackIndex(seat, nextStep, state.playerCount)!;
        const ownAtDest = state.tokens[seat].filter(
          (t) =>
            t.id !== token.id &&
            t.step >= 0 &&
            t.step < state.homeStretchStart &&
            getTokenTrackIndex(seat, t.step, state.playerCount) === destIdx
        ).length;

        if (safeSet.has(destIdx)) {
          priority += difficulty === 'hard' ? 95 : 45;
        }

        // Capture evaluation
        for (const other of state.turnOrder) {
          if (isTeammate(seat, other, state.mode)) continue;
          const oppAtCell = state.tokens[other].filter(
            (ot) =>
              getTokenTrackIndex(other, ot.step, state.playerCount) === destIdx
          );
          if (oppAtCell.length === 1 && !safeSet.has(destIdx)) {
            if (difficulty === 'easy') {
              priority += 35;
            } else if (difficulty === 'hard') {
              priority += 450 + oppAtCell[0].step * 3;
            } else {
              priority += 200;
            }
          }
        }

        if (difficulty === 'hard') {
          // Reward escaping danger & creating blockades
          if (wasThreatened) priority += 180 + token.step * 2;
          if (ownAtDest >= 1) priority += 75;
          // Penalize landing exposed to an opponent behind us
          if (ownAtDest === 0 && isCellThreatened(state, seat, destIdx, safeSet)) {
            priority -= 110 + nextStep;
          }
          priority += token.step * 1.5;
        } else {
          priority += token.step;
        }
      }
    }

    if (difficulty === 'easy') {
      priority += (Math.random() - 0.5) * 40;
    }

    if (priority > bestScore) {
      bestScore = priority;
      bestId = id;
    }
  }

  return bestId;
}
