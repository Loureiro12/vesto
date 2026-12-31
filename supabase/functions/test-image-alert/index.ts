import { HttpError, authenticate, json, serve } from "../_shared/http.ts";
import { alertConfigured, sendTestAlert } from "../_shared/image-alert.ts";

// POST /functions/v1/test-image-alert {}
// "Enviar e-mail de teste" do painel. Só administradores, e só para os
// endereços de ALERT_EMAIL_TO: quem chama não escolhe o destino.

serve(async (req) => {
  const { supabase } = await authenticate(req);
  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error) throw error;
  if (isAdmin !== true) throw new HttpError(403, "NOT_ADMIN", "Esta conta não é de administrador.");
  if (!alertConfigured()) {
    throw new HttpError(409, "ALERT_NOT_CONFIGURED", "Alerta desligado: defina RESEND_API_KEY e ALERT_EMAIL_TO no Supabase.");
  }
  try {
    return json({ recipients: await sendTestAlert() });
  } catch (sendError) {
    const message = sendError instanceof Error ? sendError.message : String(sendError);
    console.error(`test-image-alert: ${message}`);
    throw new HttpError(502, "ALERT_NOT_SENT", `O e-mail não saiu. ${message}`);
  }
});
