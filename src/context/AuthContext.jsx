import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth } from '../services/firebase';
import { db } from '../services/firebase';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState('user');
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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setLoading(true);
      setUser(u);

      if (!u) {
        setRole('user');
        setLoading(false);
        return;
      }

      try {
        const resolvedRole = await resolveRole(u.uid);
        setRole(resolvedRole);
      } catch (err) {
        console.error('Failed to resolve user role', err);
        setRole('user');
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  const isSuperAdmin = role === 'super-admin';
  const isAdmin = isSuperAdmin || role === 'admin';

  return <AuthContext.Provider value={{ user, loading, role, isAdmin, isSuperAdmin }}>{children}</AuthContext.Provider>;
}
