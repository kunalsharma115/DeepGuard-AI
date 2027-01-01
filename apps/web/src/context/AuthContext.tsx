import {
  createContext,
  useCallback,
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
import { apiClient } from '../lib/apiClient';
import { authStorage } from '../lib/storage';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<UserProfile>;
  register: (input: RegisterInput) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: UserProfile) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(() => authStorage.getUser());
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(authStorage.getAccessToken()));

  const setUser = useCallback((nextUser: UserProfile) => {
    authStorage.setUser(nextUser);
    setUserState(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!authStorage.getAccessToken()) {
      setUserState(null);
      setIsLoading(false);
      return;
    }
    try {
      const response = await apiClient.get<ApiResponse<UserProfile>>('/auth/me');
      authStorage.setUser(response.data.data);
      setUserState(response.data.data);
    } catch {
      authStorage.clear();
      setUserState(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (input: LoginInput) => {
    const response = await apiClient.post<ApiResponse<AuthResponse>>('/auth/login', input);
    const { user: nextUser, tokens } = response.data.data;
    authStorage.setSession(nextUser, tokens);
    setUserState(nextUser);
    return nextUser;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const response = await apiClient.post<ApiResponse<AuthResponse>>('/auth/register', input);
    const { user: nextUser, tokens } = response.data.data;
    authStorage.setSession(nextUser, tokens);
    setUserState(nextUser);
    return nextUser;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = authStorage.getRefreshToken();
    try {
      await apiClient.post('/auth/logout', { refreshToken });
    } catch {
      // Clear local session regardless of server logout errors
    } finally {
      authStorage.clear();
      setUserState(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    [user, isLoading, login, register, logout, refreshUser, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
