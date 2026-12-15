// Blocos que aparecem ao rolar. Onde o CSS já faz isso sozinho (animation-timeline: view()),
// este arquivo não faz nada; nos demais navegadores usa IntersectionObserver.
(function () {
  var cssResolve = window.CSS && CSS.supports && CSS.supports('animation-timeline: view()');
  var semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (cssResolve || semMovimento || !('IntersectionObserver' in window)) return;

  document.documentElement.classList.add('revela-js');
  var observador = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (entrada) {
      if (!entrada.isIntersecting) return;
      entrada.target.classList.add('visivel');
      observador.unobserve(entrada.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  document.querySelectorAll('.revela').forEach(function (bloco) { observador.observe(bloco); });
})();
