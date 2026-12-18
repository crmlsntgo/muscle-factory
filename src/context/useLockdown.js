import { useContext } from 'react';
import { LockdownContext } from './lockdownContextValue';

export const useLockdown = () => useContext(LockdownContext);
