import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { WARDROBE_BUCKET, userFolder } from "@vesto/domain";
import { revokeAppleToken } from "../_shared/apple.ts";
import { HttpError, authenticate, json, readJson, serve } from "../_shared/http.ts";
import { secretKey } from "../_shared/keys.ts";

// POST /functions/v1/delete-account { confirm: "EXCLUIR", appleAuthorizationCode? }
// Apaga as fotos do Storage e o usuário do Auth. As tabelas saem em cascata
// (todas referenciam auth.users com on delete cascade). É a única função que
// usa a service role, e só depois de validar o JWT de quem chamou.

const BodySchema = z.object({ confirm: z.literal("EXCLUIR"), appleAuthorizationCode: z.string().max(2000).optional() });

serve(async (req) => {
  const { userId } = await authenticate(req);
  const body = BodySchema.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "CONFIRMATION_REQUIRED", 'Envie { "confirm": "EXCLUIR" } para excluir a conta.');

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const storage = admin.storage.from(WARDROBE_BUCKET);

  // O Storage não tem remoção recursiva: percorre as pastas do usuário.
  let removed = 0;
  const pending = [userFolder(userId)];
  while (pending.length > 0) {
    const dir = pending.pop()!;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.list(dir, { limit: 1000, offset });
      if (error) throw error;
      const files = data.filter((entry) => entry.id !== null).map((entry) => `${dir}/${entry.name}`);
      pending.push(...data.filter((entry) => entry.id === null).map((entry) => `${dir}/${entry.name}`));
      if (files.length > 0) {
        const { error: removeError } = await storage.remove(files);
        if (removeError) throw removeError;
        removed += files.length;
      }
      if (data.length < 1000) break;
    }
  }

  // A revogação não pode impedir a exclusão: se a Apple recusar, fica no log.
  let appleRevoked = false;
  if (body.data.appleAuthorizationCode) {
    try {
      appleRevoked = await revokeAppleToken(body.data.appleAuthorizationCode, Deno.env);
    } catch (e) {
      console.error(`delete-account ${userId}: revogação da Apple falhou: ${e instanceof Error ? e.message : e}`);
    }
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw error;
  return json({ deleted: true, filesRemoved: removed, appleRevoked });
});
