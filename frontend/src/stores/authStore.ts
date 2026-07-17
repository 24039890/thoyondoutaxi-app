// src/stores/authStore.ts
import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { STORAGE_KEYS } from '../utils/constants';
import { authService } from '../services/authService';
import { socketService } from '../services/socketService';
import type { User, AuthTokens, LoginPayload, RegisterPayload } from '../types';

interface AuthState {
  user: User | null;
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  loadStoredAuth: () => Promise<void>;
  clearError: () => void;
  updateUser: (user: Partial<User>) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  tokens: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  clearError: () => set({ error: null }),

  updateUser: (partial) => {
    const current = get().user;
    if (current) {
      const updated = { ...current, ...partial };
      set({ user: updated });
      SecureStore.setItemAsync(STORAGE_KEYS.USER, JSON.stringify(updated)).catch(
        console.error,
      );
    }
  },

  loadStoredAuth: async () => {
    try {
      set({ isLoading: true });
      const [tokenStr, userStr] = await Promise.all([
        SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
        SecureStore.getItemAsync(STORAGE_KEYS.USER),
      ]);

      if (tokenStr && userStr) {
        const user: User = JSON.parse(userStr);
        const refreshToken =
          (await SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN)) ?? '';

        set({
          user,
          tokens: { accessToken: tokenStr, refreshToken },
          isAuthenticated: true,
        });

        // Connect socket on restore
        await socketService.connect();
      }
    } catch (err) {
      console.error('[AuthStore] loadStoredAuth error:', err);
      // Clear corrupted storage
      await Promise.all([
        SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
        SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN),
        SecureStore.deleteItemAsync(STORAGE_KEYS.USER),
      ]);
    } finally {
      set({ isLoading: false });
    }
  },

  login: async (payload) => {
    try {
      set({ isLoading: true, error: null });
      const { user, tokens } = await authService.login(payload);

      await Promise.all([
        SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken),
        SecureStore.setItemAsync(
          STORAGE_KEYS.REFRESH_TOKEN,
          tokens.refreshToken,
        ),
        SecureStore.setItemAsync(STORAGE_KEYS.USER, JSON.stringify(user)),
      ]);

      set({ user, tokens, isAuthenticated: true });
      await socketService.connect();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Login failed. Please try again.';
      set({ error: msg });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  register: async (payload) => {
    try {
      set({ isLoading: true, error: null });
      const { user, tokens } = await authService.register(payload);

      await Promise.all([
        SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken),
        SecureStore.setItemAsync(
          STORAGE_KEYS.REFRESH_TOKEN,
          tokens.refreshToken,
        ),
        SecureStore.setItemAsync(STORAGE_KEYS.USER, JSON.stringify(user)),
      ]);

      set({ user, tokens, isAuthenticated: true });
      await socketService.connect();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Registration failed. Please try again.';
      set({ error: msg });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  logout: async () => {
    try {
      await authService.logout();
    } finally {
      socketService.disconnect();
      await Promise.all([
        SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
        SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN),
        SecureStore.deleteItemAsync(STORAGE_KEYS.USER),
      ]);
      set({ user: null, tokens: null, isAuthenticated: false, error: null });
    }
  },
}));
