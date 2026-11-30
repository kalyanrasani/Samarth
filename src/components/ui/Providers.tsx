'use client';

import React, { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { Toaster } from 'sonner';
import { ThemeMode } from '@/types';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

const themeListeners = new Set<() => void>();

function subscribeTheme(cb: () => void) {
  themeListeners.add(cb);
  return () => {
    themeListeners.delete(cb);
  };
}

function getClientThemeSnapshot(): ThemeMode {
  try {
    const saved = localStorage.getItem('samarth_theme') || localStorage.getItem('rolecraft_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage read failure
  }
  return 'dark';
}

function getServerThemeSnapshot(): ThemeMode {
  return 'dark';
}

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getClientThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const setTheme = (next: ThemeMode) => {
    try {
      localStorage.setItem('samarth_theme', next);
    } catch {
      // Ignore storage write failure
    }
    document.documentElement.setAttribute('data-theme', next);
    themeListeners.forEach((cb) => cb());
  };

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
      <Toaster
        position="bottom-right"
        theme={theme}
        richColors
        toastOptions={{
          style: {
            borderRadius: '12px',
            border: '1px solid var(--rc-border)',
          },
        }}
      />
    </ThemeContext.Provider>
  );
}
