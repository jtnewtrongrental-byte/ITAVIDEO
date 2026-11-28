import { create } from 'zustand';
import { api, ApiError, bootstrapSession, setCsrf } from '../lib/api';
import { appBase } from '../lib/config';
import type { PublicConfig, User } from '../types';

interface AuthState {
  user: User | null;
  config: PublicConfig | null;
  loading: boolean;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (displayName: string, email: string, password: string, timezone: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
  setConfig: (config: PublicConfig | null) => void;
  isAdmin: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  config: null,
  loading: true,
  bootstrapped: false,

  bootstrap: async () => {
    try {
      const data = await bootstrapSession();
      set({ user: data.user, config: data.config, loading: false, bootstrapped: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        set({ user: null, loading: false, bootstrapped: true });
        return;
      }
      set({ loading: false, bootstrapped: true });
    }
  },

  login: async (email, password) => {
    const data = await api<{ user: User; csrf: string; config: PublicConfig }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setCsrf(data.csrf);
    set({ user: data.user, config: data.config, bootstrapped: true });
    return data.user;
  },

  register: async (displayName, email, password, timezone) => {
    const data = await api<{ user: User; csrf: string; config: PublicConfig }>('/auth/register', {
      method: 'POST',
      body: { display_name: displayName, email, password, timezone },
    });
    setCsrf(data.csrf);
    set({ user: data.user, config: data.config, bootstrapped: true });
    return data.user;
  },

  logout: async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      set({ user: null });
      window.location.href = appBase || '/';
    }
  },

  setUser: (user) => set({ user }),
  setConfig: (config) => set({ config }),
  isAdmin: () => get().user?.role === 'admin',
}));
