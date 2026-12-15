// Acordeão das perguntas frequentes: uma resposta aberta por vez.
document.querySelectorAll('.faq-pergunta').forEach(function (botao) {
  botao.addEventListener('click', function () {
    var aberta = botao.getAttribute('aria-expanded') === 'true';
    document.querySelectorAll('.faq-pergunta').forEach(function (b) {
      b.setAttribute('aria-expanded', 'false');
      document.getElementById(b.getAttribute('aria-controls')).hidden = true;
      b.querySelector('.faq-sinal').textContent = '+';
    });
    if (!aberta) {
      botao.setAttribute('aria-expanded', 'true');
      document.getElementById(botao.getAttribute('aria-controls')).hidden = false;
      botao.querySelector('.faq-sinal').textContent = '−';
    }
  });
});
