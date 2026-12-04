/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  isFirebaseConfigured,
  onAuthChange,
  reloadCurrentUser,
  sendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  upsertUserProfile,
  type AuthUserSummary,
} from '../../data';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface SignUpFormParams {
  email: string;
  password: string;
  displayName: string;
}

export interface AuthContextValue {
  user: AuthUserSummary | null;
  status: AuthStatus;
  isConfigured: boolean;
  error: unknown;
  clearError: () => void;
  loginWithGoogle: () => Promise<AuthUserSummary>;
  loginWithEmail: (
    email: string,
    password: string
  ) => Promise<AuthUserSummary>;
  registerWithEmail: (params: SignUpFormParams) => Promise<AuthUserSummary>;
  resendVerificationEmail: () => Promise<void>;
  refreshCurrentUser: () => Promise<AuthUserSummary | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [status, setStatus] = useState<AuthStatus>(
    isFirebaseConfigured ? 'loading' : 'unauthenticated'
  );
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const unsubscribe = onAuthChange(
      (authUser) => {
        setUser(authUser);
        setStatus(authUser ? 'authenticated' : 'unauthenticated');

        if (authUser && authUser.emailVerified) {
          void upsertUserProfile(authUser.uid, {
            displayName: authUser.displayName,
            photoURL: authUser.photoURL,
          }).catch(() => {
            // Non-blocking profile sync on auth state restoration
          });
        }
      },
      (listenerError) => {
        setError(listenerError);
        setStatus('unauthenticated');
      }
    );

    return () => {
      unsubscribe();
    };
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<AuthUserSummary> => {
    setError(null);
    try {
      const signedIn = await signInWithGoogle();
      setUser(signedIn);
      setStatus('authenticated');
      return signedIn;
    } catch (err) {
      setError(err);
      throw err;
    }
  }, []);

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthUserSummary> => {
      setError(null);
      try {
        const signedIn = await signInWithEmail(email, password);
        setUser(signedIn);
        setStatus('authenticated');
        return signedIn;
      } catch (err) {
        setError(err);
        throw err;
      }
    },
    []
  );

  const registerWithEmail = useCallback(
    async (params: SignUpFormParams): Promise<AuthUserSummary> => {
      setError(null);
      try {
        const created = await signUpWithEmail({
          email: params.email,
          password: params.password,
          displayName: params.displayName,
          photoURL: null,
        });
        setUser(created);
        setStatus('authenticated');
        return created;
      } catch (err) {
        setError(err);
        throw err;
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    setError(null);
    try {
      await sendVerificationEmail();
    } catch (err) {
      setError(err);
      throw err;
    }
  }, []);

  const refreshCurrentUser =
    useCallback(async (): Promise<AuthUserSummary | null> => {
      setError(null);
      try {
        const refreshed = await reloadCurrentUser();
        setUser(refreshed);
        setStatus(refreshed ? 'authenticated' : 'unauthenticated');
        return refreshed;
      } catch (err) {
        setError(err);
        throw err;
      }
    }, []);

  const logout = useCallback(async (): Promise<void> => {
    setError(null);
    try {
      await signOutUser();
      setUser(null);
      setStatus('unauthenticated');
    } catch (err) {
      setError(err);
      throw err;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isConfigured: isFirebaseConfigured,
      error,
      clearError,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      refreshCurrentUser,
      logout,
    }),
    [
      user,
      status,
      error,
      clearError,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      refreshCurrentUser,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
