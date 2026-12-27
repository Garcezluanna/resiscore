import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../firebase';
import { checkAdminStatus, ensureUserProfile } from '../services/firestoreService';
import type { UserProfile } from '../types';

export type IntendedRole = 'coordinator' | 'student' | null;

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  intendedRole: IntendedRole;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  profileWarning: string | null;
  signInWithGoogle: (role?: 'coordinator' | 'student') => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  clearIntendedRole: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [intendedRole, setIntendedRole] = useState<IntendedRole>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileWarning, setProfileWarning] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setProfile(null);
        setIsAdmin(false);
        setProfileWarning(null);
        setAuthReady(true);
        return;
      }

      setUser(nextUser);
      setProfileWarning(null);

      // 1. Evaluate coordinator privileges immediately and unlock UI without waiting for Firestore
      const isBootstrapped =
        Boolean(nextUser.emailVerified) &&
        nextUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      if (isBootstrapped) {
        setIsAdmin(true);
        setAuthReady(true);
      } else {
        setAuthReady(true);
        void checkAdminStatus(nextUser)
          .then((adminFlag) => setIsAdmin(adminFlag))
          .catch(() => setIsAdmin(false));
      }

      // 2. Sync user profile document in background so login never stalls on Firestore latency
      void ensureUserProfile(nextUser)
        .then((userProfile) => {
          setProfile(userProfile);
        })
        .catch((err) => {
          console.error('Erro ao inicializar perfil no Firestore:', err);
          setProfileWarning(
            'Não foi possível sincronizar o perfil com o Firestore no momento. Recarregue a página ou tente novamente em instantes.',
          );
        });
    });

    return unsubscribe;
  }, []);

  const signInWithGoogle = async (role?: 'coordinator' | 'student') => {
    if (role) {
      setIntendedRole(role);
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('O navegador bloqueou a janela de login. Permita popups para continuar.');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `Domínio não autorizado no Firebase Authentication ("${host}").`,
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'O login com Google não está ativado no Firebase Authentication.',
        );
      } else {
        setAuthError(
          'Não foi possível entrar com o Google. Tente novamente.',
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
    setUser(null);
    setProfile(null);
    setIsAdmin(false);
    setIntendedRole(null);
    setProfileWarning(null);
  };

  const clearAuthError = () => setAuthError(null);
  const clearIntendedRole = () => setIntendedRole(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin,
        intendedRole,
        authReady,
        signingIn,
        authError,
        profileWarning,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
        clearIntendedRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
