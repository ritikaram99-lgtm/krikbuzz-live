import { createContext, useCallback, useContext, useState } from 'react';
import { loginUser, signupUser } from '../services/authApi.js';

const STORAGE_KEY = 'krikbuzz_auth';

function readStoredAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.user) {
      return { token: parsed.token, user: parsed.user };
    }
  } catch {
    // Ignore storage read errors
  }
  return { token: null, user: null };
}

function writeStoredAuth(auth) {
  try {
    if (auth?.token && auth?.user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth);
  const [sessionMessage, setSessionMessage] = useState('');

  const saveAuth = useCallback((data) => {
    const next = { token: data.token, user: data.user };
    setAuth(next);
    setSessionMessage('');
    writeStoredAuth(next);
    return next;
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      const data = await loginUser({ email, password });
      return saveAuth(data);
    },
    [saveAuth]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      const data = await signupUser({ name, email, password });
      return saveAuth(data);
    },
    [saveAuth]
  );

  const logout = useCallback((message = '') => {
    setAuth({ token: null, user: null });
    setSessionMessage(message);
    writeStoredAuth(null);
  }, []);

  const handleAuthError = useCallback(
    (err) => {
      if (err?.status === 401) {
        logout('Your session has expired or is invalid. Please sign in again.');
        return true;
      }
      return false;
    },
    [logout]
  );

  return (
    <AuthContext.Provider
      value={{
        token: auth.token,
        user: auth.user,
        isAuthenticated: Boolean(auth.token && auth.user),
        sessionMessage,
        login,
        signup,
        logout,
        handleAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
