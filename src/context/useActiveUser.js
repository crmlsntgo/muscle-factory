import { useContext } from 'react';
import { ActiveUserContext } from './activeUserContextValue';

export const useActiveUser = () => useContext(ActiveUserContext);
