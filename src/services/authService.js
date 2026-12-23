import {
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, buildActionCodeSettings } from './firebase';

const THEME_STORAGE_KEY = 'mf_theme_mode';

const resetThemeOnSignOut = () => {
  if (typeof window === 'undefined') return;

  const root = document.documentElement;
  const appRoot = document.getElementById('root');

  localStorage.removeItem(THEME_STORAGE_KEY);
  root.classList.remove('theme-dark');
  root.classList.add('theme-light');
  document.body.classList.remove('theme-dark');
  document.body.classList.add('theme-light');

  if (appRoot) {
    appRoot.classList.remove('theme-dark');
    appRoot.classList.add('theme-light');
  }

  root.setAttribute('data-theme', 'light');
  root.style.colorScheme = 'light';
};

export const registerUser = async (email, password, displayName) => {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(userCredential.user, { displayName });
  return userCredential.user;
};

export const loginUser = async (email, password) => {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  return userCredential.user;
};

export const loginWithGoogle = async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const userCredential = await signInWithPopup(auth, provider);
  const additionalInfo = getAdditionalUserInfo(userCredential);

  return {
    user: userCredential.user,
    isNewUser: additionalInfo?.isNewUser ?? false,
  };
};

export const logoutUser = async () => {
  await signOut(auth);
  resetThemeOnSignOut();
};

export const sendPasswordReset = async (email) => {
  try {
    await sendPasswordResetEmail(auth, email, buildActionCodeSettings('/login'));
  } catch (err) {
    if (err?.code === 'auth/unauthorized-continue-uri') {
      if (import.meta.env?.DEV) {
        console.warn('[auth] Unauthorized continue URI for password reset:', err);
      }
    }
    throw err;
  }
};
