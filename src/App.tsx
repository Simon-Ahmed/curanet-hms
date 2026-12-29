import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import HospitalLogin from './pages/HospitalLogin';
import HomeRedirect from './pages/HomeRedirect';
import OnboardingActivate from './pages/OnboardingActivate';
import OnboardingWorkspace from './pages/OnboardingWorkspace';
import StaffActivatePage from './pages/StaffActivatePage';
import SetPasswordPage from './pages/SetPasswordPage';
import StaffVerifyPage from './users/StaffVerifyPage';
import HmsApp from './hms/HmsApp';

interface AuthContextType {
  isAuthenticated: boolean;
  user: User | null;
  login: (email: string, password: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  user: null,
  login: async () => ({}),
  logout: async () => {},
  refreshUser: async () => {},
  loading: true,
});

export function useAuth() {
  return useContext(AuthContext);
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, user, loading, refreshUser } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f8f7fc]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
        <p className="text-xs font-medium text-[#5d5878]">Loading…</p>
      </div>
    );
  }
  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (user?.user_metadata?.must_change_password === true) {
    return <SetPasswordPage onCompleted={() => void refreshUser()} />;
  }
  return <>{children}</>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const login = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    return {};
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  const refreshUser = async () => {
    const { data } = await supabase.auth.getUser();
    setUser(data.user ?? null);
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated: !!user, user, login, logout, refreshUser, loading }}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<HospitalLogin />} />
          <Route path="/onboarding/activate" element={<OnboardingActivate />} />
          <Route path="/staff/activate" element={<StaffActivatePage />} />
          <Route path="/verify-staff/:qrToken" element={<StaffVerifyPage />} />
          <Route
            path="/onboarding/:hospitalId"
            element={
              <ProtectedRoute>
                <OnboardingWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hms/*"
            element={
              <ProtectedRoute>
                <HmsApp />
              </ProtectedRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <HomeRedirect />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  );
}
