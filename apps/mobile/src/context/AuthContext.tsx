import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  ApiResponse,
  AuthResponse,
  LoginInput,
  RegisterInput,
  UserProfile,
} from '@deepguard/shared';
import { mobileApi } from '../lib/apiClient';
import { secureAuthStorage } from '../lib/secureStorage';

interface MobileAuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: UserProfile) => Promise<void>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export function MobileAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const token = await secureAuthStorage.getAccessToken();
      if (!token) {
        if (mounted) setIsLoading(false);
        return;
      }
      try {
        const res = await mobileApi.get<ApiResponse<UserProfile>>('/auth/me');
        await secureAuthStorage.setUser(res.data.data);
        if (mounted) setUserState(res.data.data);
      } catch {
        await secureAuthStorage.clear();
        if (mounted) setUserState(null);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const res = await mobileApi.post<ApiResponse<AuthResponse>>('/auth/login', input);
    const { user: nextUser, tokens } = res.data.data;
    await secureAuthStorage.setSession(nextUser, tokens);
    setUserState(nextUser);
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const res = await mobileApi.post<ApiResponse<AuthResponse>>('/auth/register', input);
    const { user: nextUser, tokens } = res.data.data;
    await secureAuthStorage.setSession(nextUser, tokens);
    setUserState(nextUser);
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = await secureAuthStorage.getRefreshToken();
    try {
      await mobileApi.post('/auth/logout', { refreshToken });
    } catch {
      // ignore server logout errors
    } finally {
      await secureAuthStorage.clear();
      setUserState(null);
    }
  }, []);

  const setUser = useCallback(async (nextUser: UserProfile) => {
    await secureAuthStorage.setUser(nextUser);
    setUserState(nextUser);
  }, []);

  const value = useMemo(
    () => ({ user, isLoading, login, register, logout, setUser }),
    [user, isLoading, login, register, logout, setUser]
  );

  return (
    <MobileAuthContext.Provider value={value}>
      {children}
    </MobileAuthContext.Provider>
  );
}

export function useMobileAuth() {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) {
    throw new Error('useMobileAuth must be used inside MobileAuthProvider');
  }
  return ctx;
}
