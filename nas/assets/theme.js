(function () {
  function current() {
    try { return localStorage.getItem('nas-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
    catch (_) { return 'light'; }
  }
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('[data-theme-toggle]').forEach(b => {
      b.setAttribute('aria-label', 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' mode');
      b.title = b.getAttribute('aria-label');
      if (b.classList.contains('theme-login')) b.textContent = 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' mode';
    });
  }
  apply(current());
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-theme-toggle]')) return;
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('nas-theme', next); } catch (_) {}
    apply(next);
  });
})();
