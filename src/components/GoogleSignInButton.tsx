import { Loader2 } from 'lucide-react';
import { useAuth } from './AuthContext';

interface GoogleSignInButtonProps {
  label?: string;
  fullWidth?: boolean;
  compact?: boolean;
  onSuccess?: () => void;
}

function GoogleGlyph({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.57.37-2.29V6.62H1.29A11.96 11.96 0 0 0 0 12c0 1.92.46 3.74 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  label = 'Continue with Google',
  fullWidth = false,
  compact = false,
  onSuccess,
}: GoogleSignInButtonProps) {
  const { signInWithGoogle, signingIn, authError } = useAuth();

  const handleClick = async () => {
    const ok = await signInWithGoogle();
    if (ok && onSuccess) onSuccess();
  };

  return (
    <div className={fullWidth ? 'w-full flex flex-col gap-1.5' : 'inline-flex flex-col gap-1'}>
      <button
        type="button"
        onClick={handleClick}
        disabled={signingIn}
        className={`inline-flex items-center justify-center gap-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border-[1.5px] border-light-outline-variant shadow-[0_2px_0_0_rgba(24,28,31,0.1)] hover:bg-light-surface-container-low active:translate-y-[1px] active:shadow-none transition-transform whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65 disabled:cursor-wait ${
          fullWidth ? 'w-full' : ''
        } ${
          compact
            ? 'min-h-[36px] px-3 py-1 font-label text-label-sm'
            : 'min-h-[44px] px-gutter-lg py-2 font-label text-label-lg'
        }`}
      >
        {signingIn ? (
          <Loader2 className="w-4 h-4 animate-spin text-light-primary" aria-hidden="true" />
        ) : (
          <GoogleGlyph className={compact ? 'w-4 h-4 shrink-0' : 'w-[18px] h-[18px] shrink-0'} />
        )}
        <span>{signingIn ? 'Signing in...' : label}</span>
      </button>
      {authError && !compact && (
        <p className="font-body text-label-sm text-light-error pl-2 break-words" role="alert">
          {authError}
        </p>
      )}
    </div>
  );
}
