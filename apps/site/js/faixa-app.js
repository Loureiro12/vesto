// Faixa "Baixar o app" no topo do site, só em celular: iPhone leva à App Store,
// Android ao Google Play. Quem fecha no × não vê a faixa de novo por 30 dias.
// É uma faixa própria, e não a nativa do Safari, porque boa parte das visitas
// chega pelo navegador interno do Instagram e do Facebook, onde a nativa não aparece.
(function () {
  var CHAVE = 'vestory.faixa-app.fechada';
  var DIAS = 30;
  var ua = navigator.userAgent || '';
  // O iPad mais novo se apresenta como Mac; o toque na tela é o que o denuncia.
  var ios = /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var android = /Android/.test(ua);
  if (!ios && !android) return;

  try {
    var fechada = Number(localStorage.getItem(CHAVE));
    if (fechada && Date.now() - fechada < DIAS * 86400000) return;
  } catch (erro) {
    // Sem armazenamento (navegação privada): a faixa aparece a cada visita.
  }

  var loja = ios
    ? { nome: 'na App Store', url: 'https://apps.apple.com/br/app/vestory-seu-estilo-masculino/id6841213807' }
    : { nome: 'no Google Play', url: 'https://play.google.com/store/apps/details?id=br.com.appvesto' };

  var faixa = document.createElement('aside');
  faixa.className = 'faixa-app';
  faixa.setAttribute('aria-label', 'Baixar o app Vestory');

  var fechar = document.createElement('button');
  fechar.type = 'button';
  fechar.className = 'faixa-app-fechar';
  fechar.setAttribute('aria-label', 'Fechar');
  fechar.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  fechar.addEventListener('click', function () {
    faixa.remove();
    try {
      localStorage.setItem(CHAVE, String(Date.now()));
    } catch (erro) {
      // Sem efeito.
    }
  });

  var icone = document.createElement('img');
  icone.className = 'faixa-app-icone';
  icone.src = '/assets/img/apple-touch-icon.png';
  icone.alt = '';
  icone.width = 44;
  icone.height = 44;

  var texto = document.createElement('div');
  texto.className = 'faixa-app-texto';
  var nome = document.createElement('strong');
  nome.textContent = 'Vestory';
  var detalhe = document.createElement('span');
  detalhe.textContent = 'Grátis ' + loja.nome;
  texto.appendChild(nome);
  texto.appendChild(detalhe);

  var baixar = document.createElement('a');
  baixar.className = 'faixa-app-baixar';
  baixar.href = loja.url;
  baixar.target = '_blank';
  baixar.rel = 'noopener';
  baixar.textContent = 'Baixar';
  baixar.addEventListener('click', function () {
    // Web Analytics da Vercel, quando existir: conta os toques por loja.
    if (typeof window.va === 'function') window.va('event', { name: 'faixa_app_baixar', data: { loja: ios ? 'ios' : 'android' } });
  });

  faixa.appendChild(fechar);
  faixa.appendChild(icone);
  faixa.appendChild(texto);
  faixa.appendChild(baixar);
  document.body.insertBefore(faixa, document.body.firstChild);
})();
