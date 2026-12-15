// Lista de espera: envia nome e e-mail para a função join_waitlist do Supabase.
// A chave abaixo é a pública do projeto (a mesma que vai no app); ela só permite
// incluir um e-mail, não ler a lista. Em localhost, usa o Supabase local.
(function () {
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var URL_API = local ? 'http://127.0.0.1:54321' : 'https://ntwduvbpbklsgakgwokq.supabase.co';
  var CHAVE = local ? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0' : 'sb_publishable_dZmIaeMVVwASR44uY_UfoQ_dww6R-jM';

  var form = document.getElementById('form-lista');
  if (!form) return;
  var campoNome = form.elements.nome;
  var campo = form.elements.email;
  var botao = form.querySelector('button');
  var aviso = document.getElementById('lista-aviso');

  function avisar(texto, erro) {
    aviso.textContent = texto;
    aviso.classList.toggle('erro', Boolean(erro));
  }

  // Enquanto envia, o botão mostra o giro e não aceita outro toque.
  var textoBotao = botao.textContent;
  function carregar(sim) {
    botao.disabled = sim;
    botao.classList.toggle('carregando', sim);
    botao.textContent = sim ? 'Enviando…' : textoBotao;
  }

  function recusar(alvo, texto) {
    alvo.setAttribute('aria-invalid', 'true');
    avisar(texto, true);
    alvo.focus();
  }

  form.addEventListener('submit', function (evento) {
    evento.preventDefault();
    // Campo invisível para pessoas: só robô preenche.
    if (form.elements.site.value) return;
    campoNome.removeAttribute('aria-invalid');
    campo.removeAttribute('aria-invalid');
    var nome = campoNome.value.trim();
    if (!nome) return recusar(campoNome, 'Escreva o seu nome.');
    var email = campo.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email)) {
      return recusar(campo, 'Confira o e-mail: parece que falta alguma coisa.');
    }
    carregar(true);
    avisar('');
    fetch(URL_API + '/rest/v1/rpc/join_waitlist', {
      method: 'POST',
      signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
      headers: { 'Content-Type': 'application/json', apikey: CHAVE },
      body: JSON.stringify({ p_email: email, p_platform: form.elements.aparelho.value, p_name: nome })
    }).then(function (resposta) {
      if (!resposta.ok) throw new Error(String(resposta.status));
      form.querySelector('.lista-campos').hidden = true;
      avisar('Pronto, você está na lista. Avisamos por e-mail quando o Vestory chegar.');
    }).catch(function () {
      avisar('Não deu para enviar agora. Tente de novo em instantes.', true);
    }).finally(function () { carregar(false); });
  });
})();
