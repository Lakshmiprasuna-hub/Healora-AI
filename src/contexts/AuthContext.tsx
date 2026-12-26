import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, authPersistenceReady, db, googleProvider, testConnection } from '../lib/firebase';
import { APP_CONFIG } from '../config/brand';
import { logClientEvent } from '../lib/logger';
import type { DoctorRecord, PatientRecord, UserRecord, UserRole } from '../types';
import {
  findAndLinkDoctorByEmail,
  getDoctorRecord,
  getPatientProfile,
  registerDoctor,
} from '../lib/firestoreDb';

const PENDING_ROLE_KEY = 'healora_pending_auth_role';

export interface DoctorRegisterPayload {
  fullName: string;
  mobile: string;
  qualification: string;
  designation: string;
  specialization: string;
  hospitalId: string;
  hospitalName: string;
  state: string;
  district: string;
  city?: string;
  experienceYears: number;
  availableDays: string;
  consultationHours: string;
  consultationFee: number;
  availableSlots: string[];
  registrationNumber: string;
  photoUrl?: string;
}

export interface AuthActionResult {
  ok: boolean;
  redirect: string;
  cancelled?: boolean;
  redirecting?: boolean;
  popupBlocked?: boolean;
  error?: string;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userRecord: UserRecord | null;
  patientProfile: PatientRecord | null;
  doctorRecord: DoctorRecord | null;
  isAdmin: boolean;
  authError: string | null;
  popupBlockedRole: UserRole | null;
  pendingRedirectPath: string | null;
  clearPendingRedirectPath: () => void;
  signInForRole: (targetRole: UserRole, options?: { useRedirect?: boolean }) => Promise<AuthActionResult>;
  signInPatientWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  registerPatientWithEmail: (fullName: string, email: string, password: string) => Promise<AuthActionResult>;
  signInDoctorWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  registerDoctorWithEmail: (
    email: string,
    password: string,
    profile: DoctorRegisterPayload,
  ) => Promise<AuthActionResult>;
  resetPasswordForEmail: (email: string) => Promise<{ ok: boolean; message: string }>;
  resetDoctorPassword: (email: string) => Promise<{ ok: boolean; message: string }>;
  resendVerificationEmail: () => Promise<{ ok: boolean; message: string }>;
  reloadFirebaseUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfiles: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isCancellationCode(code: string): boolean {
  return (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/user-cancelled'
  );
}

function isPopupBlockedCode(code: string): boolean {
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  );
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return '';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Please allow popups or use redirect sign-in below.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Popup sign-in is not supported in this browser mode. Please try redirect sign-in.';
    case 'auth/unauthorized-domain':
      return 'This website domain is not authorized for sign-in yet. Contact the administrator to add it in Firebase Authentication settings.';
    case 'auth/network-request-failed':
      return 'Unable to reach the sign-in service. Check your internet connection and try again.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact platform support.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Try signing in with Google or email/password.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Please wait a minute and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled for this project yet. Please use Google Sign-In or enable Email/Password in Firebase Authentication.';
    case 'auth/internal-error':
      return 'The sign-in service encountered a temporary issue. Please try again.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is blocked. Enable cookies or site storage to stay signed in.';
    default:
      return 'Sign-in could not be completed right now. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userRecord, setUserRecord] = useState<UserRecord | null>(null);
  const [patientProfile, setPatientProfile] = useState<PatientRecord | null>(null);
  const [doctorRecord, setDoctorRecord] = useState<DoctorRecord | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [popupBlockedRole, setPopupBlockedRole] = useState<UserRole | null>(null);
  const [pendingRedirectPath, setPendingRedirectPath] = useState<string | null>(null);

  // Prevent duplicate overlapping login calls (causes auth/cancelled-popup-request)
  const inFlightRef = useRef(false);

  const checkAdminPrivilege = async (user: User): Promise<boolean> => {
    const emailLower = (user.email || '').toLowerCase();
    if (user.emailVerified && emailLower === APP_CONFIG.bootstrappedAdminEmail.toLowerCase()) {
      return true;
    }
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      return adminSnap.exists();
    } catch {
      return false;
    }
  };

  const loadAccountData = async (user: User): Promise<{
    adminFlag: boolean;
    userRec: UserRecord | null;
    patRec: PatientRecord | null;
    docRec: DoctorRecord | null;
  }> => {
    const adminFlag = await checkAdminPrivilege(user);
    setIsAdmin(adminFlag);

    let userRec: UserRecord | null = null;
    try {
      const userSnap = await getDoc(doc(db, 'users', user.uid));
      userRec = userSnap.exists() ? (userSnap.data() as UserRecord) : null;
    } catch {
      userRec = null;
    }
    setUserRecord(userRec);

    let patRec: PatientRecord | null = null;
    try {
      patRec = await getPatientProfile(user.uid);
    } catch {
      patRec = null;
    }
    setPatientProfile(patRec);

    let docRec: DoctorRecord | null = null;
    try {
      docRec = await getDoctorRecord(user.uid);
      if (!docRec && user.emailVerified && user.email) {
        docRec = await findAndLinkDoctorByEmail(user.uid, user.email);
      }
    } catch {
      docRec = null;
    }
    setDoctorRecord(docRec);

    return { adminFlag, userRec, patRec, docRec };
  };

  const finalizeRoleSignIn = async (user: User, targetRole: UserRole): Promise<AuthActionResult> => {
    const adminFlag = await checkAdminPrivilege(user);

    if (targetRole === 'admin' && !adminFlag) {
      const msg =
        'This account is not authorized for Admin access. Only verified platform administrators can open the Admin Portal.';
      setAuthError(msg);
      logClientEvent('auth', 'AuthContext', 'warn', 'Unauthorized admin portal attempt blocked', {
        targetRole,
      });
      return { ok: false, redirect: '/login', error: msg };
    }

    // Create user profile document if missing (strictly prevents client privilege escalation)
    const userRef = doc(db, 'users', user.uid);
    try {
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          email: (user.email || '').toLowerCase(),
          displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
          role: targetRole === 'admin' && adminFlag ? 'admin' : targetRole === 'doctor' ? 'doctor' : 'patient',
          photoUrl: (user.photoURL || '').slice(0, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      logClientEvent('database', 'AuthContext', 'warn', 'User record sync skipped', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
    }

    await loadAccountData(user);
    setPopupBlockedRole(null);
    logClientEvent('auth', 'AuthContext', 'ok', 'Sign-in succeeded', { targetRole });

    if (targetRole === 'admin') {
      return { ok: true, redirect: '/admin/overview' };
    }
    if (targetRole === 'doctor') {
      return { ok: true, redirect: '/doctor/appointments' };
    }
    return { ok: true, redirect: '/patient/find-hospital' };
  };

  useEffect(() => {
    let active = true;
    void testConnection();

    let unsubscribe: (() => void) | undefined;

    (async () => {
      await authPersistenceReady;

      // Resolve fallback redirect sign-in if the user just returned from Google redirect
      try {
        const redirectResult = await getRedirectResult(auth);
        if (active && redirectResult?.user) {
          const rawRole = sessionStorage.getItem(PENDING_ROLE_KEY) as UserRole | null;
          sessionStorage.removeItem(PENDING_ROLE_KEY);
          const targetRole: UserRole =
            rawRole === 'admin' || rawRole === 'doctor' || rawRole === 'patient'
              ? rawRole
              : 'patient';
          const outcome = await finalizeRoleSignIn(redirectResult.user, targetRole);
          if (active && outcome.ok) {
            setPendingRedirectPath(outcome.redirect);
          }
        }
      } catch (err) {
        sessionStorage.removeItem(PENDING_ROLE_KEY);
        const code = (err as { code?: string })?.code || '';
        if (!isCancellationCode(code)) {
          const friendly = mapFirebaseAuthError(err);
          if (active && friendly) setAuthError(friendly);
          logClientEvent('auth', 'AuthContext', 'error', 'Redirect sign-in failed', { code });
        }
      }

      if (!active) return;

      unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (!active) return;
        setFirebaseUser(user);
        if (user) {
          await loadAccountData(user);
        } else {
          setUserRecord(null);
          setPatientProfile(null);
          setDoctorRecord(null);
          setIsAdmin(false);
        }
        if (active) setAuthReady(true);
      });
    })();

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const refreshProfiles = async () => {
    if (auth.currentUser) {
      await loadAccountData(auth.currentUser);
    }
  };

  const reloadFirebaseUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      setFirebaseUser(auth.currentUser);
      await loadAccountData(auth.currentUser);
      return Boolean(auth.currentUser.emailVerified);
    } catch {
      return false;
    }
  };

  const startRedirectFallback = async (targetRole: UserRole): Promise<AuthActionResult> => {
    try {
      sessionStorage.setItem(PENDING_ROLE_KEY, targetRole);
      setPopupBlockedRole(null);
      logClientEvent('auth', 'AuthContext', 'ok', 'Starting redirect sign-in fallback', {
        targetRole,
      });
      await signInWithRedirect(auth, googleProvider);
      return { ok: true, redirecting: true, redirect: '/login' };
    } catch (redirectErr) {
      sessionStorage.removeItem(PENDING_ROLE_KEY);
      const code = (redirectErr as { code?: string })?.code || '';
      const friendly = mapFirebaseAuthError(redirectErr);
      logClientEvent('auth', 'AuthContext', 'error', 'Redirect fallback failed', { code });
      if (friendly) setAuthError(friendly);
      return { ok: false, redirect: '/login', error: friendly };
    }
  };

  const signInForRole = async (
    targetRole: UserRole,
    options?: { useRedirect?: boolean },
  ): Promise<AuthActionResult> => {
    if (inFlightRef.current) {
      return { ok: false, cancelled: true, redirect: '/login' };
    }

    setAuthError(null);
    setPopupBlockedRole(null);
    inFlightRef.current = true;

    try {
      // Keep popup directly in the user click gesture for Patient & Doctor to prevent popup blockers.
      if (targetRole === 'admin' || options?.useRedirect) {
        await authPersistenceReady;
      }

      if (options?.useRedirect) {
        return await startRedirectFallback(targetRole);
      }

      const cred = await signInWithPopup(auth, googleProvider);
      return await finalizeRoleSignIn(cred.user, targetRole);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';

      // Graceful cancellation: closing the Google popup is normal user behavior, not an error.
      if (isCancellationCode(code)) {
        logClientEvent('auth', 'AuthContext', 'cancelled', 'Google sign-in popup closed by user', {
          targetRole,
          code,
        });
        return { ok: false, cancelled: true, redirect: '/login' };
      }

      // If browser blocked the popup, surface redirect fallback cleanly
      if (isPopupBlockedCode(code)) {
        setPopupBlockedRole(targetRole);
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        logClientEvent('auth', 'AuthContext', 'warn', 'Google sign-in popup blocked', {
          targetRole,
          code,
        });
        return { ok: false, popupBlocked: true, redirect: '/login', error: msg };
      }

      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      logClientEvent('auth', 'AuthContext', 'error', 'Google sign-in failed', {
        targetRole,
        code,
      });
      return { ok: false, redirect: '/login', error: msg };
    } finally {
      inFlightRef.current = false;
    }
  };

  const signInPatientWithEmail = async (
    email: string,
    password: string,
  ): Promise<AuthActionResult> => {
    if (inFlightRef.current) {
      return { ok: false, cancelled: true, redirect: '/patient/login' };
    }
    setAuthError(null);
    inFlightRef.current = true;
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await authPersistenceReady;
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const loaded = await loadAccountData(cred.user);
      logClientEvent('auth', 'AuthContext', 'ok', 'Patient email sign-in succeeded');
      return {
        ok: true,
        redirect: loaded.patRec ? '/patient/find-hospital' : '/patient/register',
      };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      logClientEvent('auth', 'AuthContext', 'error', 'Patient email sign-in failed', { code });
      return { ok: false, redirect: '/patient/login', error: msg };
    } finally {
      inFlightRef.current = false;
    }
  };

  const registerPatientWithEmail = async (
    fullName: string,
    email: string,
    password: string,
  ): Promise<AuthActionResult> => {
    if (inFlightRef.current) {
      return { ok: false, cancelled: true, redirect: '/patient/login' };
    }
    setAuthError(null);
    inFlightRef.current = true;
    const normalizedEmail = email.trim().toLowerCase();
    const safeName = fullName.trim().slice(0, 120) || 'Patient';
    try {
      await authPersistenceReady;
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      const user = cred.user;
      await updateProfile(user, { displayName: safeName }).catch(() => null);

      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        email: normalizedEmail,
        displayName: safeName,
        role: 'patient',
        photoUrl: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await sendEmailVerification(user).catch(() => null);
      await loadAccountData(user);
      logClientEvent('auth', 'AuthContext', 'ok', 'Patient account registered');
      return { ok: true, redirect: '/patient/register' };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      logClientEvent('auth', 'AuthContext', 'error', 'Patient registration failed', { code });
      return { ok: false, redirect: '/patient/login', error: msg };
    } finally {
      inFlightRef.current = false;
    }
  };

  const signInDoctorWithEmail = async (
    email: string,
    password: string,
  ): Promise<AuthActionResult> => {
    if (inFlightRef.current) {
      return { ok: false, cancelled: true, redirect: '/doctor/login' };
    }
    setAuthError(null);
    inFlightRef.current = true;
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await authPersistenceReady;
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const loaded = await loadAccountData(cred.user);
      logClientEvent('auth', 'AuthContext', 'ok', 'Doctor email sign-in succeeded');
      if (loaded.docRec?.verified && loaded.docRec.status === 'active') {
        return { ok: true, redirect: '/doctor/appointments' };
      }
      return { ok: true, redirect: '/doctor/register' };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      logClientEvent('auth', 'AuthContext', 'error', 'Doctor email sign-in failed', { code });
      return { ok: false, redirect: '/doctor/login', error: msg };
    } finally {
      inFlightRef.current = false;
    }
  };

  const registerDoctorWithEmail = async (
    email: string,
    password: string,
    profile: DoctorRegisterPayload,
  ): Promise<AuthActionResult> => {
    if (inFlightRef.current) {
      return { ok: false, cancelled: true, redirect: '/doctor/register' };
    }
    setAuthError(null);
    inFlightRef.current = true;
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await authPersistenceReady;
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      const user = cred.user;

      await updateProfile(user, { displayName: profile.fullName.trim() }).catch(() => null);

      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        email: normalizedEmail,
        displayName: profile.fullName.trim().slice(0, 120),
        role: 'doctor',
        photoUrl: (profile.photoUrl || '').trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await registerDoctor(user.uid, {
        fullName: profile.fullName.trim(),
        email: normalizedEmail,
        mobile: profile.mobile.trim(),
        qualification: profile.qualification.trim(),
        designation: profile.designation.trim(),
        specialization: profile.specialization,
        hospitalId: profile.hospitalId,
        hospitalName: profile.hospitalName,
        state: profile.state,
        district: profile.district,
        city: (profile.city || '').trim(),
        experienceYears: Number(profile.experienceYears) || 0,
        availableDays: profile.availableDays.trim() || 'Mon–Sat',
        consultationHours: profile.consultationHours.trim(),
        consultationFee: Number(profile.consultationFee) || 0,
        availableSlots: profile.availableSlots,
        registrationNumber: profile.registrationNumber.trim(),
        photoUrl: (profile.photoUrl || '').trim(),
      });

      await sendEmailVerification(user).catch(() => null);
      await loadAccountData(user);
      logClientEvent('auth', 'AuthContext', 'ok', 'Doctor account registered pending approval');

      return { ok: true, redirect: '/doctor/register' };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      logClientEvent('auth', 'AuthContext', 'error', 'Doctor registration failed', { code });
      return { ok: false, redirect: '/doctor/register', error: msg };
    } finally {
      inFlightRef.current = false;
    }
  };

  const resetPasswordForEmail = async (email: string): Promise<{ ok: boolean; message: string }> => {
    try {
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
      return {
        ok: true,
        message: 'If an account exists for that email address, a password reset link has been sent.',
      };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  };

  const resendVerificationEmail = async (): Promise<{ ok: boolean; message: string }> => {
    if (!auth.currentUser) {
      return { ok: false, message: 'Please sign in first to resend the verification email.' };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return {
        ok: true,
        message: 'Verification email sent. Please check your inbox and spam folder.',
      };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  };

  const signOut = async () => {
    try {
      sessionStorage.removeItem(PENDING_ROLE_KEY);
      await firebaseSignOut(auth);
      logClientEvent('auth', 'AuthContext', 'ok', 'User signed out');
    } catch (err) {
      logClientEvent('auth', 'AuthContext', 'warn', 'Sign-out warning', {
        reason: err instanceof Error ? err.message : 'unknown',
      });
    } finally {
      setUserRecord(null);
      setPatientProfile(null);
      setDoctorRecord(null);
      setIsAdmin(false);
      setAuthError(null);
      setPopupBlockedRole(null);
      setPendingRedirectPath(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userRecord,
        patientProfile,
        doctorRecord,
        isAdmin,
        authError,
        popupBlockedRole,
        pendingRedirectPath,
        clearPendingRedirectPath: () => setPendingRedirectPath(null),
        signInForRole,
        signInPatientWithEmail,
        registerPatientWithEmail,
        signInDoctorWithEmail,
        registerDoctorWithEmail,
        resetPasswordForEmail,
        resetDoctorPassword: resetPasswordForEmail,
        resendVerificationEmail,
        reloadFirebaseUser,
        signOut,
        refreshProfiles,
        clearAuthError: () => {
          setAuthError(null);
          setPopupBlockedRole(null);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
