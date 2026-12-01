import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { WARDROBE_BUCKET, cutoutPath, thumbnailPath } from "@vesto/domain";
import { TestUser } from "./client.ts";

// Remoção de fundo de ponta a ponta: foto -> classify-item -> serviço de
// imagens (apps/image-processing) -> recorte e miniatura no Storage.
// Só roda com o serviço no ar e CUTOUT_SERVICE_URL definida nas funções:
//   docker run --rm -p 8000:8000 vesto-image-processing

const functionsEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../supabase/functions/.env");
const configured = /^CUTOUT_SERVICE_URL=\S+/m.test(readFileSync(functionsEnv, "utf8"));
const reachable = await fetch(process.env.CUTOUT_HEALTH_URL ?? "http://127.0.0.1:8000/health")
  .then((r) => r.ok)
  .catch(() => false);

describe.skipIf(!configured || !reachable)("remoção de fundo", () => {
  let user: TestUser;
  beforeAll(async () => {
    user = await TestUser.create();
  });

  it("grava o recorte sem fundo e a miniatura ao lado da original", async () => {
    const itemId = await user.uploadPhoto("loafer.jpg");
    const { status, body } = await user.classify(itemId);
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body.status).toBe("REVIEW_REQUIRED");

    const row = (await user.item(itemId))!;
    expect(row.cutout_path).toBe(cutoutPath(user.userId, itemId));
    expect(row.thumbnail_path).toBe(thumbnailPath(user.userId, itemId));

    const storage = user.supabase.storage.from(WARDROBE_BUCKET);
    const cutout = (await storage.download(row.cutout_path!)).data!;
    const thumbnail = (await storage.download(row.thumbnail_path!)).data!;
    expect(cutout.type).toBe("image/webp");
    // WebP: "RIFF....WEBP". O recorte tem canal alfa (bloco VP8X ou VP8L).
    const header = new TextDecoder("latin1").decode(await cutout.slice(0, 16).arrayBuffer());
    expect(header.slice(0, 4)).toBe("RIFF");
    expect(header.slice(8, 12)).toBe("WEBP");
    expect(["VP8X", "VP8L"]).toContain(header.slice(12, 16));
    expect(thumbnail.size).toBeGreaterThan(500);
    expect(thumbnail.size).toBeLessThan(cutout.size);
  });

  it("mantém só a original quando o recorte não é confiável", async () => {
    // Camisa clara em fundo claro: o modelo devolve só o contorno, e o serviço recusa.
    const itemId = await user.uploadPhoto("camisa-linho.jpg");
    const { body } = await user.classify(itemId);
    expect(body.status).toBe("REVIEW_REQUIRED");
    const row = (await user.item(itemId))!;
    expect(row).toMatchObject({ cutout_path: null, thumbnail_path: null });
    expect(row.original_path).not.toBeNull();
  });

  it("não gera recorte de foto recusada na classificação", async () => {
    const itemId = await user.uploadPhoto("varias-pecas.jpg");
    expect((await user.classify(itemId)).body.status).toBe("FAILED");
    expect((await user.item(itemId))!.cutout_path).toBeNull();
  });
});
