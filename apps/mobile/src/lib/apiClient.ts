import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';
import type { ApiResponse, AuthResponse } from '@deepguard/shared';
import { secureAuthStorage } from './secureStorage';

const DEFAULT_API_URL =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:4000/api'
    : 'http://localhost:4000/api';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;

export const mobileApi = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
});

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let refreshLock: Promise<string | null> | null = null;

async function refreshSessionToken(): Promise<string | null> {
  const refreshToken = await secureAuthStorage.getRefreshToken();
  if (!refreshToken) return null;

  try {
    const res = await axios.post<ApiResponse<AuthResponse>>(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken }
    );
    const { user, tokens } = res.data.data;
    await secureAuthStorage.setSession(user, tokens);
    return tokens.accessToken;
  } catch {
    await secureAuthStorage.clear();
    return null;
  }
}

mobileApi.interceptors.request.use(async (config) => {
  const token = await secureAuthStorage.getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

mobileApi.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;
    const isAuthRoute =
      original?.url?.includes('/auth/login') ||
      original?.url?.includes('/auth/register') ||
      original?.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true;
      if (!refreshLock) {
        refreshLock = refreshSessionToken().finally(() => {
          refreshLock = null;
        });
      }
      const nextToken = await refreshLock;
      if (nextToken) {
        original.headers.Authorization = `Bearer ${nextToken}`;
        return mobileApi(original);
      }
    }
    return Promise.reject(error);
  }
);

export function extractMobileErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { error?: { message?: string }; message?: string }
      | undefined;
    if (data?.error?.message) return data.error.message;
    if (data?.message) return data.message;
    if (error.message) return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Unexpected error occurred';
}
