import { Asset } from "expo-asset";
import type { PickedPhoto } from "./upload";

// Mesmas imagens de e2e/fixtures (geradas por e2e/fixtures/generate.mjs).
// Servem para testar no simulador, que não tem câmera, e para o Maestro.
const SAMPLES: [filename: string, module: number][] = [
  ["camisa-linho.jpg", require("../../assets/samples/camisa-linho.jpg")],
  ["polo.jpg", require("../../assets/samples/polo.jpg")],
  ["chino.jpg", require("../../assets/samples/chino.jpg")],
  ["jeans.jpg", require("../../assets/samples/jeans.jpg")],
  ["loafer.jpg", require("../../assets/samples/loafer.jpg")],
  ["tenis.jpg", require("../../assets/samples/tenis.jpg")],
  ["varias-pecas.jpg", require("../../assets/samples/varias-pecas.jpg")],
];

export const samplesEnabled = process.env.EXPO_PUBLIC_SAMPLE_PHOTOS === "1";

export async function loadSamples(): Promise<PickedPhoto[]> {
  return Promise.all(
    SAMPLES.map(async ([filename, module]) => {
      const asset = await Asset.fromModule(module).downloadAsync();
      return {
        uri: asset.localUri ?? asset.uri,
        width: asset.width ?? 1200,
        height: asset.height ?? 1500,
        filename,
      };
    }),
  );
}

/** Foto de pessoa (manequim) para testar o provador no simulador. */
export async function loadPersonSample(): Promise<PickedPhoto> {
  const asset = await Asset.fromModule(require("../../assets/samples/pessoa.jpg")).downloadAsync();
  return { uri: asset.localUri ?? asset.uri, width: asset.width ?? 1200, height: asset.height ?? 1500, filename: "pessoa.jpg" };
}
