// Run in the document head so the first frame already uses the chosen theme.
(() => {
  const key = 'spendsense.theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let saved;
  try { saved = localStorage.getItem(key); } catch { /* Storage may be disabled. */ }

  function apply() {
    const theme = saved === 'dark' || saved === 'light' ? saved : system.matches ? 'dark' : 'light';
    if (root.dataset.theme === theme) return;
    root.dataset.theme = theme;
    document.querySelectorAll('[data-set-theme]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.setTheme === theme));
    });
    window.dispatchEvent(new Event('themechange'));
  }

  apply();
  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-set-theme]');
    if (!button) return;
    saved = button.dataset.setTheme;
    apply();
    try { localStorage.setItem(key, saved); } catch { /* Keep the choice for this tab. */ }
  });
  system.addEventListener('change', apply);
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    saved = event.newValue;
    apply();
  });
})();
