import { computed, readonly, ref } from 'vue';
import type { Role } from './types';

export interface AuthState {
  token: string | null;
  role: Role | null;
  username: string | null;
}

const STORAGE_KEY = 'cer.auth';

const ROLES: readonly Role[] = ['SYSTEM_ADMIN', 'CLUB_ADMIN', 'STUDENT'];

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

function emptyState(): AuthState {
  return { token: null, role: null, username: null };
}

function readState(): AuthState {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<AuthState>;
    if (!isRole(parsed.role)) return emptyState();
    return {
      token: typeof parsed.token === 'string' ? parsed.token : null,
      role: parsed.role,
      username: typeof parsed.username === 'string' ? parsed.username : null,
    };
  } catch {
    return emptyState();
  }
}

const state = ref<AuthState>(readState());

export function useAuth() {
  const isAuthenticated = computed(() => state.value.token !== null && state.value.role !== null);

  function login(token: string, role: Role, username: string): void {
    state.value = { token, role, username };
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.value));
    }
  }

  function logout(): void {
    state.value = emptyState();
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }

  return { state: readonly(state), isAuthenticated, login, logout };
}
