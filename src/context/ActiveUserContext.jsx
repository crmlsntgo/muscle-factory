import { createContext, useContext, useState, useEffect } from 'react';

const ActiveUserContext = createContext(null);

export const useActiveUser = () => useContext(ActiveUserContext);

export function ActiveUserProvider({ children }) {
  const [activeUserId, setActiveUserId] = useState(() => {
    return localStorage.getItem('activeUserId') || null;
  });
  const [activeUserData, setActiveUserData] = useState(() => {
    const stored = localStorage.getItem('activeUserData');
    return stored ? JSON.parse(stored) : null;
  });

  const switchToUser = (userId, userData) => {
    setActiveUserId(userId);
    setActiveUserData(userData);
    localStorage.setItem('activeUserId', userId);
    localStorage.setItem('activeUserData', JSON.stringify(userData));
  };

  const switchToMainAccount = (mainUserId) => {
    setActiveUserId(mainUserId);
    setActiveUserData(null);
    localStorage.setItem('activeUserId', mainUserId);
    localStorage.removeItem('activeUserData');
  };

  const clearActiveUser = () => {
    setActiveUserId(null);
    setActiveUserData(null);
    localStorage.removeItem('activeUserId');
    localStorage.removeItem('activeUserData');
  };

  return (
    <ActiveUserContext.Provider
      value={{
        activeUserId,
        activeUserData,
        switchToUser,
        switchToMainAccount,
        clearActiveUser,
      }}
    >
      {children}
    </ActiveUserContext.Provider>
  );
}
