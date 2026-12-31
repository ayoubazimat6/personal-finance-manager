import { useCallback, useEffect, useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
const KEY = 'pfm-theme';
const listeners = new Set<() => void>();

const read = (): Theme => {
  try { return (localStorage.getItem(KEY) as Theme | null) ?? 'system'; } catch { return 'system'; }
};
const apply = () => {
  const theme = read();
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111327' : '#ffffff');
};

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, read);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);
  const set = useCallback((t: Theme) => {
    try { localStorage.setItem(KEY, t); } catch { /* réglage perdu à la fermeture, sans conséquence */ }
    apply();
    for (const l of listeners) l();
  }, []);
  return [theme, set];
}
