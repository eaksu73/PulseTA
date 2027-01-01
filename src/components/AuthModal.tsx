import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Activity, AlertCircle, Lock, User, UserPlus, X } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (params: { username: string; displayName: string; password: string }) => Promise<void>;
}

export function AuthModal({ open, onClose, onLogin, onRegister }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Please enter a username.');
      return;
    }
    if (!password) {
      setError('Please enter a password.');
      return;
    }
    if (mode === 'register') {
      if (!/^[a-zA-Z0-9._-]{3,24}$/.test(cleanUser)) {
        setError('Username must be 3–24 characters (letters, numbers, ".", "_", "-").');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onLogin(cleanUser, password);
      } else {
        await onRegister({
          username: cleanUser,
          displayName: displayName.trim() || cleanUser,
          password,
        });
      }
      setPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? 'Sign in to PulseTA' : 'Create PulseTA account'}
        className="w-full sm:max-w-[400px] rounded-t-2xl sm:rounded-2xl bg-surface border border-border-strong shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
              <Activity className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-fg leading-tight">PulseTA Workspace</h2>
              <p className="text-[11px] text-fg-subtle leading-tight">Sync charts, watchlists & drawings</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-lg text-fg-subtle hover:text-fg hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-surface-2 border border-border text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`h-8 rounded-md flex items-center justify-center gap-1.5 transition-colors ${
                mode === 'login'
                  ? 'bg-surface text-fg shadow-xs border border-border'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`h-8 rounded-md flex items-center justify-center gap-1.5 transition-colors ${
                mode === 'register'
                  ? 'bg-surface text-fg shadow-xs border border-border'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-fg-muted">Username</span>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. emre"
                  className="w-full h-10 sm:h-9 pl-8 pr-3 rounded-lg bg-surface-2 border border-border text-base sm:text-sm text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
                />
              </div>
            </label>

            {mode === 'register' && (
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-fg-muted">Display Name (optional)</span>
                <input
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Emre Aksu"
                  className="w-full h-10 sm:h-9 px-3 rounded-lg bg-surface-2 border border-border text-base sm:text-sm text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
                />
              </label>
            )}

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-fg-muted">Password</span>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Enter password' : 'Min 6 characters'}
                  className="w-full h-10 sm:h-9 pl-8 pr-3 rounded-lg bg-surface-2 border border-border text-base sm:text-sm text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
                />
              </div>
            </label>

            {mode === 'register' && (
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-fg-muted">Confirm Password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-10 sm:h-9 px-3 rounded-lg bg-surface-2 border border-border text-base sm:text-sm text-fg placeholder:text-fg-subtle outline-none focus:border-accent"
                />
              </label>
            )}

            {mode === 'register' && (
              <p className="text-[11px] text-fg-subtle bg-accent-soft/60 border border-accent/20 rounded-lg px-2.5 py-2 leading-relaxed">
                Your current chart setup, watchlist, drawings, saved layouts, and alerts will be imported into your new account.
              </p>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-bear/10 border border-bear/30 px-2.5 py-2 text-[11px] text-bear">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 sm:h-9 rounded-lg bg-accent hover:bg-accent/90 text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating account…'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <p className="text-[10px] text-fg-subtle text-center">
            Guest usage stays available anytime without signing in.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
