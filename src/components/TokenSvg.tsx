interface TokenSvgProps {
  fillHex: string;
  isSelectable?: boolean;
  isHopping?: boolean;
  stackCount?: number;
  className?: string;
}

export function TokenSvg({
  fillHex,
  isSelectable = false,
  isHopping = false,
  stackCount = 1,
  className = 'w-[84%] h-[84%]',
}: TokenSvgProps) {
  return (
    <div
      className={`relative flex items-center justify-center ${className} ${
        isHopping ? 'animate-token-hop z-30' : isSelectable ? 'animate-token-ready' : ''
      }`}
    >
      {isSelectable && !isHopping && (
        <span
          aria-hidden="true"
          className="absolute -inset-[3px] rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(24,28,31,0.85)]"
        />
      )}
      {isHopping && (
        <span
          aria-hidden="true"
          className="absolute -inset-[4px] rounded-full border-2 border-amber-300 shadow-[0_0_10px_rgba(254,147,44,0.85)]"
        />
      )}
      <svg
        viewBox="0 0 32 32"
        className="w-full h-full drop-shadow-[0_2px_0_rgba(0,0,0,0.38)]"
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="14" fill={fillHex} stroke="#181C1F" strokeWidth="2.1" />
        <ellipse cx="12" cy="9.5" rx="4.2" ry="2.2" fill="#FFFFFF" opacity="0.48" />
        <circle cx="11.5" cy="15.5" r="2" fill="#181C1F" />
        <circle cx="20.5" cy="15.5" r="2" fill="#181C1F" />
        <circle cx="11" cy="14.7" r="0.7" fill="#FFFFFF" />
        <circle cx="20" cy="14.7" r="0.7" fill="#FFFFFF" />
        <path
          d="M12.5 20.2 Q16 23.2 19.5 20.2"
          fill="none"
          stroke="#181C1F"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
      {stackCount > 1 && (
        <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-light-on-surface text-white font-mono text-[9px] font-bold flex items-center justify-center border border-white leading-none tabular-nums">
          {stackCount}
        </span>
      )}
    </div>
  );
}
