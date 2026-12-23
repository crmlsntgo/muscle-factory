/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth } from '../services/firebase';
import { db } from '../services/firebase';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState('user');
  const [accountName, setAccountName] = useState('');
  const [loading, setLoading] = useState(true);

  const resolveRole = async (uid) => {
    const [superAdminSnap, adminSnap] = await Promise.all([
      getDoc(doc(db, 'superAdmins', uid)),
      getDoc(doc(db, 'adminUsers', uid)),
    ]);

    if (superAdminSnap.exists()) return 'super-admin';
    if (adminSnap.exists()) return 'admin';
    return 'user';
  };

  const resolveAccountName = async (authUser) => {
    if (!authUser?.uid) return 'Account';

    try {
      const userSnap = await getDoc(doc(db, 'users', authUser.uid));
      const profileName = userSnap.data()?.name;

      if (typeof profileName === 'string' && profileName.trim()) {
        return profileName.trim();
      }
    } catch (err) {
      console.error('Failed to resolve account name', err);
    }

    return authUser.displayName || authUser.email?.split('@')?.[0] || 'Account';
  };

  const refreshAccountName = async () => {
    if (!user) {
      setAccountName('');
      return '';
    }

    const nextName = await resolveAccountName(user);
    setAccountName(nextName);
    return nextName;
  };

  useEffect(() => {
    const syncEmailVerified = async () => {
      const current = auth.currentUser;
      if (!current?.uid || current.emailVerified !== true) return;
      try {
        const userRef = doc(db, 'users', current.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) return;
        const data = snap.data() || {};
        if (data.emailVerified === true) return;
        await updateDoc(userRef, {
          emailVerified: true,
          emailVerifiedAt: serverTimestamp(),
        });
      } catch {
        // Best-effort client-synced flag; never crash login.
      }
    };
    syncEmailVerified();
  }, [user?.uid]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setLoading(true);
      setUser(u);

      if (!u) {
        setRole('user');
        setAccountName('');
        setLoading(false);
        return;
      }

      try {
        const [resolvedRole, resolvedName] = await Promise.all([
          resolveRole(u.uid),
          resolveAccountName(u),
        ]);
        setRole(resolvedRole);
        setAccountName(resolvedName);
      } catch (err) {
        console.error('Failed to resolve user role', err);
        setRole('user');
        setAccountName(u.displayName || u.email?.split('@')?.[0] || 'Account');
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  const isSuperAdmin = role === 'super-admin';
  const isAdmin = isSuperAdmin || role === 'admin';

  return (
    <AuthContext.Provider value={{ user, loading, role, isAdmin, isSuperAdmin, accountName, refreshAccountName }}>
      {children}
    </AuthContext.Provider>
  );
}
