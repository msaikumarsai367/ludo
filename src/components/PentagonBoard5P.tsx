import { useMemo } from 'react';
import { SEAT_META } from '../data/assets';
import {
  countFinished,
  getTokenTrackIndex,
  PENTAGON_SECTORS,
  SAFE_TRACK_INDICES_5P,
} from '../game/ludoEngine';
import type { LudoGameState, SeatColor, TokenState } from '../game/types';

interface PentagonBoard5PProps {
  game: LudoGameState;
  isMyTurn: boolean;
  hoppingTokenId: string | null;
  trailKey: string | null;
  onSelectToken: (tokenId: string) => void;
}

const CX = 300;
const CY = 300;
const R_START = 66;
const CELL_W = 30;
const CELL_H = 33.5;

function polarPoint(sectorIdx: number, u: number, j: number): { x: number; y: number; angleDeg: number } {
  const angleDeg = -90 + sectorIdx * 72;
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const px = -Math.sin(rad);
  const py = Math.cos(rad);

  const radial = R_START + (j + 0.5) * CELL_H;
  const tangent = u * CELL_W;

  return {
    x: CX + dx * radial + px * tangent,
    y: CY + dy * radial + py * tangent,
    angleDeg,
  };
}

function SvgCoin({
  x,
  y,
  fillHex,
  radius = 12,
  selectable = false,
  hopping = false,
  stackCount = 1,
  onClick,
}: {
  x: number;
  y: number;
  fillHex: string;
  radius?: number;
  selectable?: boolean;
  hopping?: boolean;
  stackCount?: number;
  onClick?: () => void;
}) {
  const scale = hopping ? 1.24 : selectable ? 1.08 : 1;

  return (
    <g
      transform={`translate(${x}, ${y}) scale(${scale})`}
      onClick={onClick}
      className={selectable ? 'cursor-pointer' : undefined}
      style={{
        transition: 'transform 160ms cubic-bezier(0.2, 0.8, 0.3, 1)',
      }}
    >
      {hopping && (
        <circle
          cx={0}
          cy={0}
          r={radius + 4}
          fill="none"
          stroke="#FE932C"
          strokeWidth={3}
          opacity={0.95}
        />
      )}
      {selectable && !hopping && (
        <circle
          cx={0}
          cy={0}
          r={radius + 3.5}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={3}
          className="animate-pulse"
        />
      )}
      <circle cx={0} cy={2} r={radius} fill="rgba(0,0,0,0.28)" />
      <circle cx={0} cy={0} r={radius} fill={fillHex} stroke="#181C1F" strokeWidth={2} />
      <ellipse
        cx={-radius * 0.25}
        cy={-radius * 0.4}
        rx={radius * 0.3}
        ry={radius * 0.16}
        fill="#FFFFFF"
        opacity={0.48}
      />
      <circle cx={-radius * 0.28} cy={-radius * 0.04} r={radius * 0.14} fill="#181C1F" />
      <circle cx={radius * 0.28} cy={-radius * 0.04} r={radius * 0.14} fill="#181C1F" />
      <circle cx={-radius * 0.32} cy={-radius * 0.1} r={radius * 0.05} fill="#FFFFFF" />
      <circle cx={radius * 0.24} cy={-radius * 0.1} r={radius * 0.05} fill="#FFFFFF" />
      <path
        d={`M ${-radius * 0.24} ${radius * 0.28} Q 0 ${radius * 0.5} ${radius * 0.24} ${radius * 0.28}`}
        fill="none"
        stroke="#181C1F"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      {stackCount > 1 && (
        <g transform={`translate(${radius * 0.72}, ${-radius * 0.72})`}>
          <circle cx={0} cy={0} r={6.5} fill="#181C1F" stroke="#FFFFFF" strokeWidth={1.2} />
          <text
            x={0}
            y={3.2}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="IBM Plex Mono, monospace"
          >
            {stackCount}
          </text>
        </g>
      )}
    </g>
  );
}

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (-90 + i * 36) * (Math.PI / 180);
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(' ');
}

export function PentagonBoard5P({
  game,
  isMyTurn,
  hoppingTokenId,
  trailKey,
  onSelectToken,
}: PentagonBoard5PProps) {
  // Build outer track cell geometry (65 cells)
  const outerCells = useMemo(() => {
    const cells: Array<{
      index: number;
      x: number;
      y: number;
      angleDeg: number;
      isStartSeat: SeatColor | null;
      isSafe: boolean;
      isEntryArrowSeat: SeatColor | null;
    }> = [];

    for (let s = 0; s < 5; s++) {
      const seat = PENTAGON_SECTORS[s];
      // Left lane (u = -1, outward j = 0..4)
      for (let j = 0; j <= 4; j++) {
        const index = s * 13 + j;
        const p = polarPoint(s, -1, j);
        cells.push({
          index,
          ...p,
          isStartSeat: null,
          isSafe: SAFE_TRACK_INDICES_5P.has(index),
          isEntryArrowSeat: null,
        });
      }
      // Tip clockwise (-1, 0, +1 at j = 5)
      const tipOrder: Array<[-1 | 0 | 1, number]> = [
        [-1, 5],
        [0, 6],
        [1, 7],
      ];
      for (const [u, offset] of tipOrder) {
        const index = s * 13 + offset;
        const p = polarPoint(s, u, 5);
        cells.push({
          index,
          ...p,
          isStartSeat: null,
          isSafe: SAFE_TRACK_INDICES_5P.has(index),
          isEntryArrowSeat: u === 0 ? seat : null,
        });
      }
      // Right lane (u = +1, inward j = 4..0)
      for (let k = 0; k <= 4; k++) {
        const j = 4 - k;
        const index = s * 13 + 8 + k;
        const p = polarPoint(s, 1, j);
        cells.push({
          index,
          ...p,
          isStartSeat: k === 0 ? seat : null,
          isSafe: SAFE_TRACK_INDICES_5P.has(index),
          isEntryArrowSeat: null,
        });
      }
    }
    return cells;
  }, []);

  // Build home stretch geometry (5 cells per seat)
  const stretchCells = useMemo(() => {
    const map: Record<SeatColor, Array<{ x: number; y: number; angleDeg: number; stepIdx: number }>> = {
      green: [],
      amber: [],
      purple: [],
      blue: [],
      red: [],
    };
    for (let s = 0; s < 5; s++) {
      const seat = PENTAGON_SECTORS[s];
      for (let i = 0; i < 5; i++) {
        const j = 4 - i; // enters at outer j=4 heading inward to j=0
        const p = polarPoint(s, 0, j);
        map[seat].push({ ...p, stepIdx: 64 + i });
      }
    }
    return map;
  }, []);

  // Map outer track index -> tokens
  const outerTokensMap = useMemo(() => {
    const map = new Map<number, TokenState[]>();
    for (const seat of PENTAGON_SECTORS) {
      for (const t of game.tokens[seat] ?? []) {
        const idx = getTokenTrackIndex(seat, t.step, 5);
        if (idx === null) continue;
        const arr = map.get(idx) ?? [];
        arr.push(t);
        map.set(idx, arr);
      }
    }
    return map;
  }, [game.tokens]);

  // Map stretch key ("seat:step") -> tokens
  const stretchTokensMap = useMemo(() => {
    const map = new Map<string, TokenState[]>();
    for (const seat of PENTAGON_SECTORS) {
      for (const t of game.tokens[seat] ?? []) {
        if (t.step >= 64 && t.step <= 68) {
          const key = `${seat}:${t.step}`;
          const arr = map.get(key) ?? [];
          arr.push(t);
          map.set(key, arr);
        }
      }
    }
    return map;
  }, [game.tokens]);

  // Inner pentagon vertices for the 5 center finish triangles
  const pentagonVertices = useMemo(() => {
    const rVert = R_START / Math.cos((36 * Math.PI) / 180) + 1.5;
    return [0, 1, 2, 3, 4].map((s) => {
      const angle = (-90 - 36 + s * 72) * (Math.PI / 180);
      return {
        x: CX + rVert * Math.cos(angle),
        y: CY + rVert * Math.sin(angle),
      };
    });
  }, []);

  return (
    <div className="relative w-full aspect-square rounded-md overflow-hidden bg-[#FDF3D7] border-2 border-light-on-surface">
      <svg viewBox="0 0 600 600" className="w-full h-full block select-none">
        {/* Subtle botanical radial background */}
        <defs>
          <radialGradient id="pentagon-bg" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#FFF8E6" />
            <stop offset="100%" stopColor="#F5E1B5" />
          </radialGradient>
        </defs>
        <rect width="600" height="600" fill="url(#pentagon-bg)" />

        {/* 5 Corner Yards tucked into the wedges between arms */}
        {PENTAGON_SECTORS.map((seat, s) => {
          const meta = SEAT_META[seat];
          const yardAngleDeg = -90 + s * 72 + 36;
          const rad = (yardAngleDeg * Math.PI) / 180;
          const yx = CX + Math.cos(rad) * 194;
          const yy = CY + Math.sin(rad) * 194;
          const yardTokens = (game.tokens[seat] ?? []).filter((t) => t.step === -1);
          const homeCount = countFinished(game.tokens, seat, 69);
          const isTurn = game.currentTurn === seat && game.phase !== 'GAME_OVER';

          const offsets: Array<[number, number]> = [
            [-18, -18],
            [18, -18],
            [-18, 18],
            [18, 18],
          ];

          return (
            <g key={`yard-${seat}`} transform={`translate(${yx}, ${yy})`}>
              {/* Outer colored frame */}
              <circle
                cx={0}
                cy={0}
                r={52}
                fill={meta.hex}
                stroke={isTurn ? '#FFFFFF' : '#181C1F'}
                strokeWidth={isTurn ? 4.2 : 2.6}
              />
              {/* Inner cream pad */}
              <circle
                cx={0}
                cy={0}
                r={40}
                fill="#FEF3C7"
                stroke="#181C1F"
                strokeWidth={1.8}
              />

              {/* 4 yard token slots */}
              {offsets.map(([ox, oy], idx) => {
                const token = yardTokens[idx];
                const isSelectable =
                  !!token &&
                  isMyTurn &&
                  game.phase === 'MOVE' &&
                  game.legalTokenIds.includes(token.id);
                return (
                  <g key={idx}>
                    <circle
                      cx={ox}
                      cy={oy}
                      r={13}
                      fill="rgba(255,255,255,0.6)"
                      stroke="rgba(24,28,31,0.18)"
                      strokeWidth={1.2}
                    />
                    {token && (
                      <SvgCoin
                        x={ox}
                        y={oy}
                        fillHex={meta.tokenFill}
                        radius={11.5}
                        selectable={isSelectable}
                        hopping={hoppingTokenId === token.id}
                        onClick={isSelectable ? () => onSelectToken(token.id) : undefined}
                      />
                    )}
                  </g>
                );
              })}

              {/* Finished pill badge */}
              {homeCount > 0 && (
                <g transform="translate(36, -36)">
                  <circle cx={0} cy={0} r={12} fill="#181C1F" stroke="#FFFFFF" strokeWidth={1.8} />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {homeCount}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Outer Track Cells (65 boxes) */}
        {outerCells.map((cell) => {
          const isStart = cell.isStartSeat !== null;
          const fill = isStart ? SEAT_META[cell.isStartSeat!].hex : '#FEF3C7';
          const isTrail = trailKey === `5p:${cell.index}`;

          return (
            <g
              key={`outer-${cell.index}`}
              transform={`translate(${cell.x}, ${cell.y}) rotate(${cell.angleDeg + 90})`}
            >
              <rect
                x={-CELL_W / 2}
                y={-CELL_H / 2}
                width={CELL_W}
                height={CELL_H}
                fill={fill}
                stroke="#181C1F"
                strokeWidth={1.35}
                rx={2.5}
              />
              {isTrail && (
                <rect
                  x={-CELL_W / 2 + 2}
                  y={-CELL_H / 2 + 2}
                  width={CELL_W - 4}
                  height={CELL_H - 4}
                  fill="#FE932C"
                  opacity={0.45}
                  rx={2}
                />
              )}
              {cell.isSafe && (
                <polygon
                  points={starPoints(0, 0, 8.5, 4)}
                  fill={isStart ? '#FFFFFF' : '#904D00'}
                  opacity={isStart ? 0.92 : 0.72}
                />
              )}
              {cell.isEntryArrowSeat && (
                <path
                  d="M 0 6 L -6 -4 L 6 -4 Z"
                  fill={SEAT_META[cell.isEntryArrowSeat].hex}
                />
              )}
            </g>
          );
        })}

        {/* Colored Home Stretch Boxes (5 per seat) */}
        {PENTAGON_SECTORS.map((seat) =>
          stretchCells[seat].map((cell) => {
            const isTrail = trailKey === `5p:${seat}:${cell.stepIdx}`;
            return (
              <g
                key={`stretch-${seat}-${cell.stepIdx}`}
                transform={`translate(${cell.x}, ${cell.y}) rotate(${cell.angleDeg + 90})`}
              >
                <rect
                  x={-CELL_W / 2}
                  y={-CELL_H / 2}
                  width={CELL_W}
                  height={CELL_H}
                  fill={SEAT_META[seat].hex}
                  stroke="#181C1F"
                  strokeWidth={1.35}
                  rx={2.5}
                />
                {isTrail && (
                  <rect
                    x={-CELL_W / 2 + 2}
                    y={-CELL_H / 2 + 2}
                    width={CELL_W - 4}
                    height={CELL_H - 4}
                    fill="#FFFFFF"
                    opacity={0.45}
                    rx={2}
                  />
                )}
              </g>
            );
          })
        )}

        {/* Center 5-Triangle Finish Pentagon */}
        {PENTAGON_SECTORS.map((seat, s) => {
          const v1 = pentagonVertices[s];
          const v2 = pentagonVertices[(s + 1) % 5];
          const tx = (CX + v1.x + v2.x) / 3;
          const ty = (CY + v1.y + v2.y) / 3;
          const homeCount = countFinished(game.tokens, seat, 69);

          return (
            <g key={`center-${seat}`}>
              <polygon
                points={`${CX},${CY} ${v1.x.toFixed(1)},${v1.y.toFixed(1)} ${v2.x.toFixed(1)},${v2.y.toFixed(1)}`}
                fill={SEAT_META[seat].triangleHex}
                stroke="#181C1F"
                strokeWidth={2}
              />
              {homeCount > 0 && (
                <text
                  x={tx}
                  y={ty + 4.5}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="14"
                  fontWeight="800"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {homeCount}
                </text>
              )}
            </g>
          );
        })}

        {/* Active Coins on Outer Track */}
        {outerCells.map((cell) => {
          const list = outerTokensMap.get(cell.index);
          if (!list || list.length === 0) return null;
          const topToken =
            list.find(
              (t) =>
                hoppingTokenId === t.id ||
                (isMyTurn && game.phase === 'MOVE' && game.legalTokenIds.includes(t.id))
            ) ?? list[0];
          const isSelectable =
            isMyTurn && game.phase === 'MOVE' && game.legalTokenIds.includes(topToken.id);

          return (
            <SvgCoin
              key={`tok-o-${cell.index}`}
              x={cell.x}
              y={cell.y}
              fillHex={SEAT_META[topToken.seat].tokenFill}
              radius={11.5}
              selectable={isSelectable}
              hopping={hoppingTokenId === topToken.id}
              stackCount={list.length}
              onClick={isSelectable ? () => onSelectToken(topToken.id) : undefined}
            />
          );
        })}

        {/* Active Coins on Home Stretches */}
        {PENTAGON_SECTORS.map((seat) =>
          stretchCells[seat].map((cell) => {
            const list = stretchTokensMap.get(`${seat}:${cell.stepIdx}`);
            if (!list || list.length === 0) return null;
            const topToken =
              list.find(
                (t) =>
                  hoppingTokenId === t.id ||
                  (isMyTurn && game.phase === 'MOVE' && game.legalTokenIds.includes(t.id))
              ) ?? list[0];
            const isSelectable =
              isMyTurn && game.phase === 'MOVE' && game.legalTokenIds.includes(topToken.id);

            return (
              <SvgCoin
                key={`tok-s-${seat}-${cell.stepIdx}`}
                x={cell.x}
                y={cell.y}
                fillHex={SEAT_META[topToken.seat].tokenFill}
                radius={11.5}
                selectable={isSelectable}
                hopping={hoppingTokenId === topToken.id}
                stackCount={list.length}
                onClick={isSelectable ? () => onSelectToken(topToken.id) : undefined}
              />
            );
          })
        )}
      </svg>
    </div>
  );
}
