import { effectivePlan } from "@vesto/domain";
import { authenticate, errorResponse, json, serve } from "../_shared/http.ts";
import { adminClient } from "../_shared/plan.ts";
import { RevenueCatError, syncSubscriber } from "../_shared/revenuecat.ts";

// POST /functions/v1/sync-subscription
// Confere a assinatura e os créditos de quem chamou no RevenueCat e grava no
// banco. O app chama logo depois de uma compra ou de "Restaurar compras",
// para não depender da chegada do aviso (webhook).

serve(async (req) => {
  const { userId } = await authenticate(req);
  try {
    const state = await syncSubscriber(adminClient(), userId);
    return json({ plan: effectivePlan({ ...state, courtesy_until: null }), status: state.status, periodEndsAt: state.period_ends_at });
  } catch (error) {
    if (!(error instanceof RevenueCatError)) throw error;
    console.error(`sync-subscription ${userId}: ${error.message}`);
    return errorResponse(503, "BILLING_UNAVAILABLE", "Não conseguimos conferir a sua assinatura agora. Tente de novo em instantes.");
  }
});
