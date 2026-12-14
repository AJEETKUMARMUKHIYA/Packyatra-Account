import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase.ts';
import { api, extractErrorMessage } from '../lib/api.ts';

export type RoleName = 'Admin' | 'Accountant' | 'Operations' | 'Viewer';

export interface AppUserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  roleName: RoleName;
  isActive: boolean;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: AppUserProfile | null;
  loading: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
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

  const fetchBackendProfile = async () => {
    try {
      const res = await api.get<{ user: AppUserProfile }>('/auth/me');
      if (!res.data || typeof res.data !== 'object' || !res.data.user) {
        throw new Error('Unable to load user profile from server.');
      }
      setProfile(res.data.user);
      setAuthError(null);
    } catch (err) {
      setProfile(null);
      setAuthError(extractErrorMessage(err, 'Failed to verify user role and permissions.'));
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setLoading(true);
        await fetchBackendProfile();
        setLoading(false);
      } else {
        setProfile(null);
        setAuthError(null);
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const signIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(extractErrorMessage(err, 'Google sign-in was cancelled or failed.'));
    }
  };

  const signOutUser = async () => {
    await logOut();
    setProfile(null);
  };

  const role = profile?.roleName;
  const canEditBookings = role === 'Admin' || role === 'Operations';
  const canDeleteBookings = role === 'Admin';
  const canManagePayments = role === 'Admin' || role === 'Accountant';
  const canManageTax = role === 'Admin' || role === 'Accountant';
  const canManageSettingsAndUsers = role === 'Admin';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        authError,
        signIn,
        signOutUser,
        refreshProfile: fetchBackendProfile,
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
