// Lê no Mailpit (e-mails do Supabase local) o código de 6 dígitos mais recente
// enviado para EMAIL e o deixa em output.code.
var base = "http://127.0.0.1:54324/api/v1";
var code = null;
// O e-mail leva um instante para chegar: tenta algumas vezes.
for (var attempt = 0; attempt < 40 && !code; attempt++) {
  var found = json(http.get(base + "/search?query=" + encodeURIComponent("to:" + EMAIL)).body).messages;
  // SKIP ignora os e-mails já usados em passos anteriores do fluxo.
  if (found.length > Number(SKIP)) {
    var message = json(http.get(base + "/message/" + found[0].ID).body);
    var match = /\b(\d{6})\b/.exec(message.Text);
    if (match) code = match[1];
  }
}
if (!code) throw new Error("Nenhum código chegou para " + EMAIL);
output.code = code;
