/* Applique le thème avant l'affichage pour éviter un flash. Fichier séparé car la CSP interdit le script en ligne. */
(function () {
  var theme = 'system';
  try { theme = localStorage.getItem('pfm-theme') || 'system'; } catch (e) { /* stockage indisponible */ }
  var dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#111327' : '#ffffff');
})();
