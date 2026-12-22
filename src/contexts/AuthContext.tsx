import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, testConnection } from '../lib/firebase';
import { APP_CONFIG } from '../config/brand';
import type { DoctorRecord, PatientRecord, UserRecord, UserRole } from '../types';
import {
  findAndLinkDoctorByEmail,
  getDoctorRecord,
  getPatientProfile,
  registerDoctor,
} from '../lib/firestoreDb';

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

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userRecord: UserRecord | null;
  patientProfile: PatientRecord | null;
  doctorRecord: DoctorRecord | null;
  isAdmin: boolean;
  authError: string | null;
  signInForRole: (targetRole: UserRole) => Promise<{ ok: boolean; redirect: string; error?: string }>;
  signInDoctorWithEmail: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; redirect: string; error?: string }>;
  registerDoctorWithEmail: (
    email: string,
    password: string,
    profile: DoctorRegisterPayload,
  ) => Promise<{ ok: boolean; redirect: string; error?: string }>;
  resetDoctorPassword: (email: string) => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
  refreshProfiles: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Enable it and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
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

  const loadAccountData = async (user: User) => {
    const emailLower = (user.email || '').toLowerCase();
    const isBootstrappedAdmin =
      user.emailVerified && emailLower === APP_CONFIG.bootstrappedAdminEmail.toLowerCase();

    let adminFlag = isBootstrappedAdmin;
    if (!adminFlag) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        adminFlag = adminSnap.exists();
      } catch {
        adminFlag = false;
      }
    }
    setIsAdmin(adminFlag);

    try {
      const userSnap = await getDoc(doc(db, 'users', user.uid));
      if (userSnap.exists()) {
        setUserRecord(userSnap.data() as UserRecord);
      } else {
        setUserRecord(null);
      }
    } catch {
      setUserRecord(null);
    }

    try {
      const pat = await getPatientProfile(user.uid);
      setPatientProfile(pat);
    } catch {
      setPatientProfile(null);
    }

    try {
      let docRec = await getDoctorRecord(user.uid);
      if (!docRec && user.emailVerified && user.email) {
        docRec = await findAndLinkDoctorByEmail(user.uid, user.email);
      }
      setDoctorRecord(docRec);
    } catch {
      setDoctorRecord(null);
    }
  };

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await loadAccountData(user);
      } else {
        setUserRecord(null);
        setPatientProfile(null);
        setDoctorRecord(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshProfiles = async () => {
    if (auth.currentUser) {
      await loadAccountData(auth.currentUser);
    }
  };

  const signInForRole = async (
    targetRole: UserRole,
  ): Promise<{ ok: boolean; redirect: string; error?: string }> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      const emailLower = (user.email || '').toLowerCase();
      const isBootstrappedAdmin =
        user.emailVerified && emailLower === APP_CONFIG.bootstrappedAdminEmail.toLowerCase();

      let adminFlag = isBootstrappedAdmin;
      if (!adminFlag) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          adminFlag = adminSnap.exists();
        } catch {
          adminFlag = false;
        }
      }

      if (targetRole === 'admin' && !adminFlag) {
        const msg =
          'This account is not provisioned for Admin access. Admin accounts must be authorized by the platform owner.';
        setAuthError(msg);
        return { ok: false, redirect: '/login', error: msg };
      }

      // Create user role doc (preventing privilege escalation on client)
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'User',
          role: targetRole === 'admin' && adminFlag ? 'admin' : targetRole,
          photoUrl: user.photoURL || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await loadAccountData(user);

      if (targetRole === 'admin') {
        return { ok: true, redirect: '/admin/overview' };
      }
      if (targetRole === 'doctor') {
        let existingDoc = await getDoctorRecord(user.uid);
        if (!existingDoc && user.emailVerified && user.email) {
          existingDoc = await findAndLinkDoctorByEmail(user.uid, user.email);
        }
        return {
          ok: true,
          redirect: existingDoc?.verified && existingDoc.status === 'active'
            ? '/doctor/appointments'
            : '/doctor/register',
        };
      }
      const existingPat = await getPatientProfile(user.uid);
      return {
        ok: true,
        redirect: existingPat ? '/patient/find-hospital' : '/patient/register',
      };
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, redirect: '/login', error: msg };
    }
  };

  const signInDoctorWithEmail = async (
    email: string,
    password: string,
  ): Promise<{ ok: boolean; redirect: string; error?: string }> => {
    setAuthError(null);
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const user = cred.user;
      await loadAccountData(user);

      let docRec = await getDoctorRecord(user.uid);
      if (!docRec && user.emailVerified && user.email) {
        docRec = await findAndLinkDoctorByEmail(user.uid, user.email);
      }

      if (!docRec) {
        return { ok: true, redirect: '/doctor/register' };
      }
      if (docRec.verified && docRec.status === 'active') {
        return { ok: true, redirect: '/doctor/appointments' };
      }
      return { ok: true, redirect: '/doctor/register' };
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, redirect: '/doctor/login', error: msg };
    }
  };

  const registerDoctorWithEmail = async (
    email: string,
    password: string,
    profile: DoctorRegisterPayload,
  ): Promise<{ ok: boolean; redirect: string; error?: string }> => {
    setAuthError(null);
    const normalizedEmail = email.trim().toLowerCase();
    try {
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

      return { ok: true, redirect: '/doctor/register' };
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, redirect: '/doctor/register', error: msg };
    }
  };

  const resetDoctorPassword = async (email: string): Promise<{ ok: boolean; message: string }> => {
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

  const signOut = async () => {
    await firebaseSignOut(auth);
    setUserRecord(null);
    setPatientProfile(null);
    setDoctorRecord(null);
    setIsAdmin(false);
    setAuthError(null);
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
        signInForRole,
        signInDoctorWithEmail,
        registerDoctorWithEmail,
        resetDoctorPassword,
        signOut,
        refreshProfiles,
        clearAuthError: () => setAuthError(null),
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
