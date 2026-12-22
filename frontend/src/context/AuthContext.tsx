import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { AuthUser, UserRole } from '../types';
import { useLanguage } from './LanguageContext';

interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  primaryCondition?: string;
  specialty?: string;
  department?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const { setLanguage } = useLanguage();

  const syncLangFromUser = useCallback(
    (u: AuthUser | null) => {
      if (u?.preferredLanguage === 'te' || u?.preferredLanguage === 'en') {
        const stored = localStorage.getItem('caretrack_language');
        if (!stored) {
          void setLanguage(u.preferredLanguage, false);
        }
      }
    },
    [setLanguage]
  );

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(data.user);
      syncLangFromUser(data.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        localStorage.removeItem('caretrack_session_token');
      }
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [syncLangFromUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<{ user: AuthUser; token: string }>('/auth/login', {
        email,
        password,
      });
      if (data.token) {
        localStorage.setItem('caretrack_session_token', data.token);
      }
      setUser(data.user);
      syncLangFromUser(data.user);
      return data.user;
    },
    [syncLangFromUser]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const data = await api.post<{ user: AuthUser; token: string }>('/auth/register', payload);
      if (data.token) {
        localStorage.setItem('caretrack_session_token', data.token);
      }
      setUser(data.user);
      return data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local session regardless of network hiccup
    }
    localStorage.removeItem('caretrack_session_token');
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
