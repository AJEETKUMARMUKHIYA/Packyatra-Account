import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, extractErrorMessage } from '../lib/api.ts';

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

function fallbackPermissionsForRole(roleName: string): RolePermissions {
  switch (roleName) {
    case 'Admin':
      return {
        canEditBookings: true,
        canDeleteBookings: true,
        canManagePayments: true,
        canManageTax: true,
        canManageSettingsAndUsers: true,
      };
    case 'Accountant':
      return {
        canEditBookings: false,
        canDeleteBookings: false,
        canManagePayments: true,
        canManageTax: true,
        canManageSettingsAndUsers: false,
      };
    case 'Operations':
      return {
        canEditBookings: true,
        canDeleteBookings: false,
        canManagePayments: false,
        canManageTax: false,
        canManageSettingsAndUsers: false,
      };
    default:
      return {
        canEditBookings: false,
        canDeleteBookings: false,
        canManagePayments: false,
        canManageTax: false,
        canManageSettingsAndUsers: false,
      };
  }
}

interface AuthContextValue {
  profile: AppUserProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  needsAdminSetup: boolean;
  defaultAdminUsername: string;
  availableRoles: RoleDefinition[];
  refreshRoles: () => Promise<AppUserProfile | null>;
  loginWithCredentials: (username: string, password: string) => Promise<boolean>;
  setupInitialAdmin: (username: string, displayName: string, password: string) => Promise<boolean>;
  signOutUser: () => Promise<void>;
  canEditBookings: boolean;
  canDeleteBookings: boolean;
  canManagePayments: boolean;
  canManageTax: boolean;
  canManageSettingsAndUsers: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<AppUserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState<boolean>(false);
  const [defaultAdminUsername, setDefaultAdminUsername] = useState<string>('admin');
  const [availableRoles, setAvailableRoles] = useState<RoleDefinition[]>(DEFAULT_FALLBACK_ROLES);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const refreshRoles = useCallback(async () => {
    try {
      const res = await api.get<{
        needsAdminSetup?: boolean;
        defaultUsername?: string;
        roles?: RoleDefinition[];
        user?: AppUserProfile | null;
      }>('/auth/setup-status');
      if (typeof res.data?.needsAdminSetup === 'boolean') {
        setNeedsAdminSetup(res.data.needsAdminSetup);
      }
      if (typeof res.data?.defaultUsername === 'string' && res.data.defaultUsername.trim()) {
        setDefaultAdminUsername(res.data.defaultUsername.trim());
      }
      if (Array.isArray(res.data?.roles) && res.data.roles.length > 0) {
        setAvailableRoles(res.data.roles);
      }
      return res.data?.user ?? null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    const bootstrapSession = async () => {
      setLoading(true);
      const user = await refreshRoles();
      if (active) {
        setProfile(user);
        setLoading(false);
      }
    };

    bootstrapSession();
    return () => {
      active = false;
    };
  }, [refreshRoles]);

  const loginWithCredentials = async (username: string, password: string): Promise<boolean> => {
    setAuthError(null);
    try {
      const res = await api.post<{ user?: AppUserProfile }>('/auth/login', {
        username: username.trim(),
        password,
      });
      if (res.data?.user) {
        setProfile(res.data.user);
        return true;
      }
      setAuthError('Unexpected response from login endpoint.');
      return false;
    } catch (err) {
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
      const res = await api.post<{ user?: AppUserProfile }>('/auth/setup-admin', {
        username: username.trim(),
        displayName: displayName.trim(),
        password,
      });
      if (res.data?.user) {
        setProfile(res.data.user);
        setNeedsAdminSetup(false);
        return true;
      }
      setAuthError('Failed to configure initial Admin account.');
      return false;
    } catch (err) {
      setAuthError(extractErrorMessage(err, 'Failed to configure initial Admin account.'));
      return false;
    }
  };

  const signOutUser = async (): Promise<void> => {
    setAuthError(null);
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore logout transport errors and clear local session state
    } finally {
      setProfile(null);
      await refreshRoles();
    }
  };

  const resolvedPermissions = profile
    ? profile.permissions ||
      availableRoles.find((r) => r.name === profile.roleName) ||
      fallbackPermissionsForRole(profile.roleName)
    : {
        canEditBookings: false,
        canDeleteBookings: false,
        canManagePayments: false,
        canManageTax: false,
        canManageSettingsAndUsers: false,
      };

  const isAdmin = profile?.roleName === 'Admin';

  return (
    <AuthContext.Provider
      value={{
        profile,
        loading,
        authError,
        clearAuthError,
        needsAdminSetup,
        defaultAdminUsername,
        availableRoles,
        refreshRoles,
        loginWithCredentials,
        setupInitialAdmin,
        signOutUser,
        canEditBookings: Boolean(isAdmin || resolvedPermissions.canEditBookings),
        canDeleteBookings: Boolean(isAdmin || resolvedPermissions.canDeleteBookings),
        canManagePayments: Boolean(isAdmin || resolvedPermissions.canManagePayments),
        canManageTax: Boolean(isAdmin || resolvedPermissions.canManageTax),
        canManageSettingsAndUsers: Boolean(isAdmin || resolvedPermissions.canManageSettingsAndUsers),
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
