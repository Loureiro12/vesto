// Página de convite (/i/CODIGO): mostra o código do influenciador, conta a
// visita e os toques nos botões das lojas pela função track_referral do
// Supabase, e leva o código junto no link do Google Play. Não guarda nada
// sobre quem visita: só o código, o tipo de aparelho e a hora.
(function () {
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var URL_API = local ? 'http://127.0.0.1:54321' : 'https://ntwduvbpbklsgakgwokq.supabase.co';
  var CHAVE = local ? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0' : 'sb_publishable_dZmIaeMVVwASR44uY_UfoQ_dww6R-jM';

  // O código vem do endereço (/i/CODIGO) ou, ao testar na sua máquina, de ?c=CODIGO.
  var doCaminho = (location.pathname.match(/\/i\/([^/]+)/) || [])[1];
  var bruto = doCaminho || new URLSearchParams(location.search).get('c') || '';
  var codigo = decodeURIComponent(bruto).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

  var agente = navigator.userAgent || '';
  var aparelho = /android/i.test(agente) ? 'ANDROID' : /iphone|ipad|ipod/i.test(agente) ? 'IOS' : 'OTHER';

  // No celular, só o botão da loja daquele aparelho.
  if (aparelho !== 'OTHER') {
    document.querySelectorAll('#convite-lojas li').forEach(function (item) {
      if (item.getAttribute('data-loja') !== aparelho) item.hidden = true;
    });
  }

  function registrar(tipo) {
    return fetch(URL_API + '/rest/v1/rpc/track_referral', {
      method: 'POST',
      headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: codigo, p_kind: tipo, p_platform: aparelho }),
      keepalive: true,
    }).then(function (resposta) {
      return resposta.ok ? resposta.json() : false;
    }).catch(function () {
      return false;
    });
  }

  if (codigo.length < 4) return;

  // Recarregar a página na mesma aba não conta outra visita.
  var marca = 'vestory-convite-' + codigo;
  var jaContou = false;
  try { jaContou = sessionStorage.getItem(marca) === '1'; } catch (e) { /* sem armazenamento */ }

  function mostrar() {
    document.getElementById('convite-codigo').textContent = codigo;
    document.getElementById('convite-caixa').hidden = false;
    document.getElementById('convite-passos').hidden = false;

    // O Google Play entrega este texto ao app depois da instalação.
    var play = document.querySelector('#convite-lojas li[data-loja="ANDROID"] a');
    play.href += '&referrer=' + encodeURIComponent('vestory_code=' + codigo);

    document.querySelectorAll('#convite-lojas a').forEach(function (link) {
      link.addEventListener('click', function () { registrar('STORE'); });
    });

    var aviso = document.getElementById('convite-aviso');
    document.getElementById('convite-copiar').addEventListener('click', function () {
      var feito = function () { aviso.textContent = 'Código copiado.'; };
      var falhou = function () { aviso.textContent = 'Não deu para copiar. Anote o código: ' + codigo; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(codigo).then(feito, falhou);
      else falhou();
    });
  }

  if (jaContou) {
    mostrar();
    return;
  }
  registrar('VISIT').then(function (valido) {
    // Código que não existe (ou parceria pausada): a página fica como um convite comum, sem código.
    if (valido !== true) return;
    try { sessionStorage.setItem(marca, '1'); } catch (e) { /* sem armazenamento */ }
    mostrar();
  });
})();
