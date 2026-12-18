import { useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { ThemeContext } from './themeContextValue';

const THEME_STORAGE_KEY = 'mf_theme_mode';

const getStoredTheme = () => {
  if (typeof window === 'undefined') return 'light';

  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  if (savedTheme === 'dark' || savedTheme === 'light') {
    return savedTheme;
  }

  return 'light';
};

const applyThemeToDom = (theme) => {
  const root = document.documentElement;
  const appRoot = document.getElementById('root');

  root.classList.toggle('theme-dark', theme === 'dark');
  root.classList.toggle('theme-light', theme === 'light');
  document.body.classList.toggle('theme-dark', theme === 'dark');
  document.body.classList.toggle('theme-light', theme === 'light');

  if (appRoot) {
    appRoot.classList.toggle('theme-dark', theme === 'dark');
    appRoot.classList.toggle('theme-light', theme === 'light');
  }

  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
};

export function ThemeProvider({ children }) {
  const { user, loading } = useAuth();
  const [theme, setTheme] = useState(getStoredTheme);

  useEffect(() => {
    if (typeof window === 'undefined' || loading) return undefined;

    const frameId = window.requestAnimationFrame(() => {
      if (!user) {
        if (theme !== 'light') setTheme('light');
        localStorage.removeItem(THEME_STORAGE_KEY);
        return;
      }

      const savedTheme = getStoredTheme();
      if (savedTheme !== theme) setTheme(savedTheme);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [user, loading, theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const resolvedTheme = !loading && !user ? 'light' : theme;
    applyThemeToDom(resolvedTheme);

    if (!loading && !user) {
      localStorage.removeItem(THEME_STORAGE_KEY);
      return;
    }

    if (!loading && user) {
      localStorage.setItem(THEME_STORAGE_KEY, resolvedTheme);
    }
  }, [theme, user, loading]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const resetTheme = () => {
    setTheme('light');
    if (typeof window !== 'undefined') {
      localStorage.removeItem(THEME_STORAGE_KEY);
      applyThemeToDom('light');
    }
  };

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
      resetTheme,
    }),
    [theme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
