import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { Toaster } from 'sonner';
import { AuthView } from './components/AuthView.tsx';
import { PublicSite, type PublicPageRoute } from './components/PublicSite.tsx';
import { WorkspaceShell } from './components/app/WorkspaceShell.tsx';
import { auth, authFetch } from './lib/firebase.ts';
import type { SessionPayload } from './types.ts';

const PUBLIC_ROUTES = new Set<string>([
  '/',
  '/features',
  '/pricing',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
]);

function normalizeRoute(path: string): string {
  const cleaned = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (
    PUBLIC_ROUTES.has(cleaned) ||
    cleaned === '/login' ||
    cleaned === '/register' ||
    cleaned === '/app'
  ) {
    return cleaned;
  }
  return '/';
}

export default function App() {
  const [route, setRoute] = useState<string>(() => normalizeRoute(window.location.pathname));
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('clientflow-theme');
    return saved ? saved === 'dark' : true;
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Sync `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('clientflow-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('clientflow-theme', 'light');
    }
  }, [isDark]);

  // Listen to browser back/forward
  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((target: string) => {
    const next = normalizeRoute(target);
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    setRoute(next);
  }, []);

  const loadSession = useCallback(async (workspaceId?: number) => {
    setSessionLoading(true);
    setSessionError(null);
    try {
      const res = await authFetch('/api/me', {}, workspaceId);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load workspace session.');
      setSession(data);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Session synchronization failed.');
    } finally {
      setSessionLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        loadSession();
      } else {
        setSession(null);
      }
    });
    return () => unsub();
  }, [loadSession]);

  // Protected route guard & auth route redirect
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser && route === '/app') {
      navigate('/login');
    } else if (firebaseUser && (route === '/login' || route === '/register')) {
      navigate('/app');
    }
  }, [authReady, firebaseUser, route, navigate]);

  const renderBody = () => {
    if (route === '/login' || route === '/register') {
      if (authReady && firebaseUser) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#080B12]">
            <div className="text-center space-y-3">
              <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#3B82F6]" />
              <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
                Redirecting to your workspace...
              </p>
            </div>
          </div>
        );
      }
      return (
        <AuthView
          initialMode={route === '/register' ? 'register' : 'login'}
          onNavigate={navigate}
          onAuthenticated={() => navigate('/app')}
        />
      );
    }

    if (route === '/app') {
      if (!authReady || (firebaseUser && sessionLoading && !session)) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#080B12]">
            <div className="text-center space-y-3">
              <Loader2 className="h-7 w-7 animate-spin mx-auto text-[#3B82F6]" />
              <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
                Loading your workspace...
              </p>
            </div>
          </div>
        );
      }

      if (sessionError && !session) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#080B12] px-4">
            <div className="max-w-md w-full rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#151D2B] p-6 text-center space-y-4">
              <h2 className="font-display text-lg font-semibold">Workspace Sync Error</h2>
              <p className="text-sm text-slate-600 dark:text-[#94A3B8]">{sessionError}</p>
              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => loadSession()}
                  className="px-4 py-2 rounded-lg bg-[#3B82F6] text-white text-sm font-medium cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm cursor-pointer"
                >
                  Back Home
                </button>
              </div>
            </div>
          </div>
        );
      }

      if (session) {
        return (
          <WorkspaceShell
            session={session}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            onRefreshSession={loadSession}
            onNavigatePublic={navigate}
          />
        );
      }

      return null;
    }

    return (
      <PublicSite
        route={route as PublicPageRoute}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onNavigate={navigate}
        isAuthenticated={Boolean(firebaseUser)}
      />
    );
  };

  return (
    <>
      <Toaster theme={isDark ? 'dark' : 'light'} position="bottom-right" richColors />
      {renderBody()}
    </>
  );
}
