import { useState } from 'react';
import { Download, MoreVertical, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const btnClasses = `inline-flex items-center justify-center gap-1.5 rounded-full bg-light-surface-container-lowest text-light-primary border-[1.5px] border-light-primary shadow-[0_2px_0_0_rgba(0,38,130,0.16)] hover:bg-seat-blue-tint font-label text-label-sm whitespace-nowrap shrink-0 cursor-pointer ${
    compact ? 'min-h-[34px] px-2.5 py-1' : 'min-h-[40px] px-gutter-md py-1.5'
  }`;

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={btnClasses}>
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (!isIOS && !isAndroid) return null;

  return (
    <>
      <button type="button" onClick={() => setShowGuide(true)} className={btnClasses}>
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>{isIOS ? 'Get App' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-dark-surface/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm p-gutter-xl rounded-xl bg-light-surface-container-lowest text-light-on-surface border-[1.5px] border-light-outline-variant shadow-[0_8px_0_0_rgba(0,0,0,0.2)] flex flex-col gap-gutter-md animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-headline-md">
                {isIOS ? 'Install LudoVox on iPhone' : 'Install LudoVox on Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-light-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <p className="font-body text-body-md text-light-on-surface-variant flex flex-col gap-2">
                <span className="flex items-center gap-2">
                  1. Tap the <Share className="w-4 h-4 text-light-primary inline shrink-0" /> <strong>Share</strong> button in Safari.
                </span>
                <span>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </p>
            ) : (
              <p className="font-body text-body-md text-light-on-surface-variant flex flex-col gap-2">
                <span className="flex items-center gap-2">
                  1. Tap the <MoreVertical className="w-4 h-4 text-light-primary inline shrink-0" /> <strong>Menu</strong> icon in Chrome.
                </span>
                <span>
                  2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </span>
                <span className="text-[12px] text-light-on-surface-variant/80">
                  Tip: Open the shared app link directly in Chrome for one-tap install.
                </span>
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[44px] w-full rounded-full bg-light-primary text-white font-label text-label-lg cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
