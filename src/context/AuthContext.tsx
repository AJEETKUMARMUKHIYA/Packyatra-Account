import React, { createContext, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase.ts';
import { api, extractErrorMessage, getSessionToken, setSessionToken } from '../lib/api.ts';

export type RoleName = string;

export interface RolePermissions {
  canEditBookings: boolean;
  canDeleteBookings: boolean;
  canManagePayments: boolean;
  canManageTax: boolean;
  canManageSettingsAndUsers: boolean;
}

export interface RoleDefinition extends RolePermissions {
  id: number;
  name: string;
  description: string;
  isSystem: boolean;
  userCount?: number;
}

export interface AppUserProfile {
  id: number;
  uid: string | null;
  username: string;
  email: string;
  displayName: string;
  roleName: RoleName;
  permissions?: RolePermissions;
  isActive: boolean;
  hasPassword?: boolean;
  lastLoginDate?: string | null;
}

const DEFAULT_FALLBACK_ROLES: RoleDefinition[] = [
  {
    id: 1,
    name: 'Admin',
    description: 'Full system access, user management, settings, bookings, payments, and reports',
    isSystem: true,
    canEditBookings: true,
    canDeleteBookings: true,
    canManagePayments: true,
    canManageTax: true,
    canManageSettingsAndUsers: true,
  },
  {
    id: 2,
    name: 'Accountant',
    description: 'Financial records, GST, TDS, token & vendor payments, and reports',
    isSystem: true,
    canEditBookings: false,
    canDeleteBookings: false,
    canManagePayments: true,
    canManageTax: true,
    canManageSettingsAndUsers: false,
  },
  {
    id: 3,
    name: 'Operations',
    description: 'Create and update bookings, view vendor details and MIS',
    isSystem: true,
    canEditBookings: true,
    canDeleteBookings: false,
    canManagePayments: false,
    canManageTax: false,
    canManageSettingsAndUsers: false,
  },
  {
    id: 4,
    name: 'Viewer',
    description: 'Read-only access to dashboard, MIS, and reports',
    isSystem: true,
    canEditBookings: false,
    canDeleteBookings: false,
    canManagePayments: false,
    canManageTax: false,
    canManageSettingsAndUsers: false,
  },
];

interface AuthContextValue {
  firebaseUser: User | null;
  profile: AppUserProfile | null;
  loading: boolean;
  authError: string | null;
  needsAdminSetup: boolean;
  defaultAdminUsername: string;
  availableRoles: RoleDefinition[];
  loginWithCredentials: (
    username: string,
    password: string,
  ) => Promise<boolean>;
  setupInitialAdmin: (
    username: string,
    displayName: string,
    password: string,
  ) => Promise<boolean>;
  signIn: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshRoles: () => Promise<void>;
  clearAuthError: () => void;
  canEditBookings: boolean;
  canDeleteBookings: boolean;
  canManagePayments: boolean;
  canManageTax: boolean;
  canManageSettingsAndUsers: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AppUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [defaultAdminUsername, setDefaultAdminUsername] = useState('admin');
  const [availableRoles, setAvailableRoles] = useState<RoleDefinition[]>(DEFAULT_FALLBACK_ROLES);

  const checkSetupStatus = async () => {
    try {
      const res = await api.get<{
        needsAdminSetup: boolean;
        defaultUsername?: string;
        roles?: RoleDefinition[];
      }>('/auth/setup-status');
      setNeedsAdminSetup(Boolean(res.data?.needsAdminSetup));
      if (res.data?.defaultUsername) {
        setDefaultAdminUsername(res.data.defaultUsername);
      }
      if (Array.isArray(res.data?.roles) && res.data.roles.length > 0) {
        setAvailableRoles(res.data.roles);
      }
    } catch {
      setNeedsAdminSetup(false);
    }
  };

  const fetchBackendProfile = async () => {
    try {
      const res = await api.get<{ user: AppUserProfile }>('/auth/me');
      if (!res.data || typeof res.data !== 'object' || !res.data.user) {
        throw new Error('Unable to load user profile from server.');
      }
      setProfile(res.data.user);
      setAuthError(null);
    } catch (err) {
      setSessionToken(null);
      setProfile(null);
      setAuthError(extractErrorMessage(err, 'Failed to verify user role and permissions.'));
    }
  };

  useEffect(() => {
    checkSetupStatus();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user && !getSessionToken()) {
        setLoading(true);
        await fetchBackendProfile();
        setLoading(false);
      } else if (!getSessionToken()) {
        setProfile(null);
        setLoading(false);
      } else {
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const loginWithCredentials = async (
    username: string,
    password: string,
  ): Promise<boolean> => {
    setAuthError(null);
    try {
      const res = await api.post<{ token: string; user: AppUserProfile }>('/auth/login', {
        username,
        password,
      });
      setSessionToken(res.data.token);
      setProfile(res.data.user);
      setNeedsAdminSetup(false);
      if (auth.currentUser) {
        await logOut();
      }
      return true;
    } catch (err) {
      setSessionToken(null);
      setAuthError(extractErrorMessage(err, 'Invalid username or password.'));
      return false;
    }
  };

  const setupInitialAdmin = async (
    username: string,
    displayName: string,
    password: string,
  ): Promise<boolean> => {
    setAuthError(null);
    try {
      const res = await api.post<{ token: string; user: AppUserProfile }>('/auth/setup-admin', {
        username,
        displayName,
        password,
      });
      setSessionToken(res.data.token);
      setProfile(res.data.user);
      setNeedsAdminSetup(false);
      if (auth.currentUser) {
        await logOut();
      }
      return true;
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 403) {
        setNeedsAdminSetup(false);
        return loginWithCredentials(username, password);
      }
      setSessionToken(null);
      setAuthError(extractErrorMessage(err, 'Failed to create initial Admin account.'));
      return false;
    }
  };

  const signIn = async (): Promise<boolean> => {
    setAuthError(null);
    try {
      setSessionToken(null);
      await signInWithGoogle();
      return true;
    } catch (err) {
      setAuthError(extractErrorMessage(err, 'Google sign-in was cancelled or failed.'));
      return false;
    }
  };

  const signOutUser = async () => {
    setSessionToken(null);
    setProfile(null);
    setAuthError(null);
    if (auth.currentUser) {
      await logOut();
    }
    await checkSetupStatus();
  };

  const clearAuthError = () => setAuthError(null);

  const role = profile?.roleName;
  const perms = profile?.permissions;
  const canEditBookings = perms ? Boolean(perms.canEditBookings) : role === 'Admin' || role === 'Operations';
  const canDeleteBookings = perms ? Boolean(perms.canDeleteBookings) : role === 'Admin';
  const canManagePayments = perms ? Boolean(perms.canManagePayments) : role === 'Admin' || role === 'Accountant';
  const canManageTax = perms ? Boolean(perms.canManageTax) : role === 'Admin' || role === 'Accountant';
  const canManageSettingsAndUsers = perms ? Boolean(perms.canManageSettingsAndUsers) : role === 'Admin';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        authError,
        needsAdminSetup,
        defaultAdminUsername,
        availableRoles,
        loginWithCredentials,
        setupInitialAdmin,
        signIn,
        signOutUser,
        refreshProfile: fetchBackendProfile,
        refreshRoles: checkSetupStatus,
        clearAuthError,
        canEditBookings,
        canDeleteBookings,
        canManagePayments,
        canManageTax,
        canManageSettingsAndUsers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
