import { useState } from 'react';
import { SEAT_META } from '../data/assets';
import type { SeatColor } from '../game/types';

interface AvatarProps {
  src: string;
  alt: string;
  seat?: SeatColor;
  sizeClass?: string;
  ringWidth?: string;
  className?: string;
}

export function Avatar({
  src,
  alt,
  seat,
  sizeClass = 'w-12 h-12',
  ringWidth = 'border-2',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const meta = seat ? SEAT_META[seat] : null;
  const initials = alt
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2);

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden shrink-0 ${ringWidth} ${
        meta ? meta.borderClass : 'border-light-outline-variant'
      } ${meta ? meta.tintClass : 'bg-light-surface-container'} flex items-center justify-center ${className}`}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className={`font-display font-bold text-sm ${meta ? meta.textClass : 'text-light-on-surface'}`}>
          {initials || 'LV'}
        </span>
      )}
    </div>
  );
}
