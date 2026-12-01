export const THEME_STORAGE_KEY = "ss-theme";

/** Inline script text for a next/script beforeInteractive tag in layout.tsx.
 * Kept here (not hand-duplicated in JSX) so the storage key and fallback
 * logic can never drift out of sync with the provider above. */
// Dark by default (owner request); the bright entry flow (landing, login,
// register, password pages) stays light so light text never lands on light
// surfaces. An explicit saved light choice is respected everywhere.
export const THEME_BOOTSTRAP_SCRIPT = `
(function () {
  try {
    var ENTRY = ['/', '/login', '/register', '/forgot-password', '/reset-password'];
    var p = location.pathname;
    if (p.length > 1) p = p.replace(/\\/+$/, '');
    var saved = null;
    try { saved = localStorage.getItem('${THEME_STORAGE_KEY}'); } catch (e) {}
    var t = ENTRY.indexOf(p) !== -1 ? 'light' : (saved === 'light' ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
`;
