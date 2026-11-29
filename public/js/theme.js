// Seçilen tema (açık/koyu/sistem) sayfa çizilmeden önce uygulanır; yanıp sönmeyi önler.
(function () {
  try {
    var t = localStorage.getItem('theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* depolama kapalı olabilir */ }
}());
