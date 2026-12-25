interface DiceFaceProps {
  value: number;
  rolling?: boolean;
  sizeClass?: string;
}

const PIP_MAP: Record<number, ReadonlyArray<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export function DiceFace({ value, rolling = false, sizeClass = 'w-8 h-8' }: DiceFaceProps) {
  const safeVal = value >= 1 && value <= 6 ? value : 6;
  const pips = PIP_MAP[safeVal];

  return (
    <span
      className={`${sizeClass} rounded-sm bg-light-surface-container-lowest border-[1.5px] border-light-on-surface/25 shadow-[inset_0_-2px_0_rgba(24,28,31,0.12)] flex items-center justify-center shrink-0 ${
        rolling ? 'animate-dice-tumble' : ''
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-[82%] h-[82%]" aria-hidden="true">
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={safeVal === 1 ? 14 : 11}
            fill={safeVal === 6 ? '#B91C1C' : '#181C1F'}
          />
        ))}
      </svg>
      <span className="sr-only">{safeVal}</span>
    </span>
  );
}
