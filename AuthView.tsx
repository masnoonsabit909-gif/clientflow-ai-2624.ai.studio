import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import {
  loginWithEmail,
  registerWithEmail,
  sendResetEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';
import { Logo } from './Logo.tsx';
import { Button } from './ui/button.tsx';
import { Input, Label } from './ui/input.tsx';

export type AuthMode = 'login' | 'register' | 'reset';

interface AuthViewProps {
  initialMode: AuthMode;
  onNavigate: (route: string) => void;
  onAuthenticated: () => void;
}

function mapFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled on this project yet. Use Continue with Google below, or enable Email/Password in Firebase Console.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthView({ initialMode, onNavigate, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onAuthenticated();
    } catch (err) {
      setError(mapFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        if (!email.trim()) {
          setError('Please enter your account email address.');
          return;
        }
        await sendResetEmail(email.trim());
        setNotice('Password reset instructions have been sent to your email address.');
      } else if (mode === 'register') {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          return;
        }
        await registerWithEmail(fullName.trim(), email.trim(), password);
        onAuthenticated();
      } else {
        await loginWithEmail(email.trim(), password);
        onAuthenticated();
      }
    } catch (err) {
      setError(mapFirebaseError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#080B12] flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white transition-colors mb-8 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to CLIENTFLOW AI
        </button>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-7 shadow-sm">
          <div className="mb-6">
            <Logo />
            <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {mode === 'login' && 'Sign in to your workspace'}
              {mode === 'register' && 'Create your workspace'}
              {mode === 'reset' && 'Reset your password'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-[#94A3B8]">
              {mode === 'login' && 'Access your clients, pipeline, projects, and invoices.'}
              {mode === 'register' && 'Start on the free Starter plan. No credit card required.'}
              {mode === 'reset' && 'Enter your email and we will send a password recovery link.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full h-11 justify-center font-medium"
                onClick={handleGoogle}
                disabled={busy}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                )}
                Continue with Google
              </Button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400 dark:text-slate-500">or with email</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <Label htmlFor="auth-name">Full Name</Label>
                <Input
                  id="auth-name"
                  type="text"
                  placeholder="Alex Rivera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <Label htmlFor="auth-email">Work Email</Label>
              <Input
                id="auth-email"
                type="email"
                placeholder="alex@studio.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="auth-password" className="mb-0">
                    Password
                  </Label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode('reset');
                      }}
                      className="text-xs text-[#3B82F6] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="auth-password"
                  type="password"
                  placeholder="••••••••"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            )}

            <Button type="submit" className="w-full h-10" disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : mode === 'reset' ? (
                <>
                  <Mail className="h-4 w-4" />
                  Send Reset Link
                </>
              ) : mode === 'register' ? (
                'Create Free Account'
              ) : (
                'Sign In'
              )}
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-600 dark:text-[#94A3B8]">
            {mode === 'login' && (
              <>
                New to CLIENTFLOW AI?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setMode('register');
                  }}
                  className="font-medium text-[#3B82F6] hover:underline cursor-pointer"
                >
                  Create a free workspace
                </button>
              </>
            )}
            {mode === 'register' && (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setMode('login');
                  }}
                  className="font-medium text-[#3B82F6] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setMode('login');
                }}
                className="font-medium text-[#3B82F6] hover:underline cursor-pointer"
              >
                Return to sign in
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="mt-8 text-center text-xs text-slate-500 dark:text-slate-500">
        By continuing, you agree to our{' '}
        <button
          type="button"
          onClick={() => onNavigate('/terms')}
          className="underline hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          Terms of Service
        </button>{' '}
        and{' '}
        <button
          type="button"
          onClick={() => onNavigate('/privacy')}
          className="underline hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          Privacy Policy
        </button>
        .
      </p>
    </div>
  );
}
