import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useData } from '../data/hooks';
import { readAll } from '../data/db';
import * as services from '../data/services';
import { can as canDo } from './permissions';

const SESSION_KEY = 'ngcrm:session';
const SCOPE_KEY = 'ngcrm:scope';
// Set when someone signs out on purpose, so the next person starts on their own dashboard
// instead of the page the previous user was on.
export const SIGNED_OUT_KEY = 'ngcrm:signed-out';

const AuthContext = createContext(null);

function readSession() {
  try {
    const id = localStorage.getItem(SESSION_KEY);
    return id ? readAll('users').find((u) => u.id === id && u.active) ?? null : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const [sessionUser, setSessionUser] = useState(readSession);
  const [scope, setScopeState] = useState(() => {
    try {
      return localStorage.getItem(SCOPE_KEY) || null;
    } catch {
      return null;
    }
  });
  const { users, branches } = useData('users', 'branches');

  // Keep the signed-in user in sync with edits made by an admin.
  const liveUser = users.find((u) => u.id === sessionUser?.id) ?? sessionUser;
  const user = liveUser?.active ? liveUser : null;

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.setItem(SIGNED_OUT_KEY, '1');
    } catch {
      /* ignore */
    }
    setSessionUser(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    if (sessionUser && liveUser && !liveUser.active) logout();
  }, [sessionUser, liveUser, logout]);

  const login = useCallback(async (username, password) => {
    const u = await services.login(username, password);
    try {
      localStorage.setItem(SESSION_KEY, u.id);
      sessionStorage.removeItem(SIGNED_OUT_KEY);
    } catch {
      /* ignore */
    }
    setSessionUser(u);
    return u;
  }, []);

  const setScope = useCallback((branchId) => {
    setScopeState(branchId || null);
    try {
      if (branchId) localStorage.setItem(SCOPE_KEY, branchId);
      else localStorage.removeItem(SCOPE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(() => {
    const isAdmin = user?.role === 'admin';
    // Admins pick a branch (or all). Everyone else is locked to their own branch.
    const validScope = scope && branches.some((b) => b.id === scope) ? scope : null;
    const branchId = isAdmin ? validScope : user?.branchId ?? null;
    return {
      user,
      isAdmin,
      // GST admin: all admin powers, but only GST bills are listed (for showing to the tax department).
      gstOnly: isAdmin && !!user?.gstOnly,
      branchId,
      branch: branches.find((b) => b.id === branchId) ?? null,
      setScope,
      login,
      logout,
      can: (perm) => canDo(user, perm),
    };
  }, [user, scope, branches, setScope, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
