/// <reference types="vite/client" />
// Sample mode: render the app with a fictional in-memory dataset and no auth.
// Enable by adding `?sample` to the URL (this is what the live demo on the landing page
// embeds), or with `VITE_SAMPLE=1 yarn dev`.
export const IS_SAMPLE: boolean =
  (import.meta.env.DEV && import.meta.env.VITE_SAMPLE === '1') ||
  (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('sample'));

// The demo shares an origin with the real app, so it must never touch a signed-in
// person's saved settings or session. In sample mode all storage is kept in memory.
if (IS_SAMPLE && typeof window !== 'undefined') {
  const memory = (): Storage => {
    const m = new Map<string, string>();
    return {
      get length() { return m.size; },
      clear: () => m.clear(),
      getItem: (k) => (m.has(k) ? m.get(k)! : null),
      key: (i) => Array.from(m.keys())[i] ?? null,
      removeItem: (k) => { m.delete(k); },
      setItem: (k, v) => { m.set(k, String(v)); },
    };
  };
  try {
    Object.defineProperty(window, 'localStorage', { value: memory(), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: memory(), configurable: true });
  } catch { /* ignore */ }
}

// Screenshot helpers (sample mode only): show a couple of goals expanded, and
// `?sample&reflection` opens last month's reflection once data has loaded.
if (IS_SAMPLE) {
  try { localStorage.setItem('expandedGoals', JSON.stringify(['qg0', 'qg1'])); } catch { /* ignore */ }
}
export const SAMPLE_OPEN_REFLECTION: boolean =
  IS_SAMPLE && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('reflection');
