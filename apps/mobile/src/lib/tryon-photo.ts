import type { PickedPhoto } from "./upload";

// Foto escolhida no provador, a caminho da conferência. Não vai como parâmetro
// da rota: o endereço do arquivo pode ter "%40" ou "%2F", que a navegação
// decodifica, e a foto deixa de ser encontrada.
let picked: PickedPhoto | null = null;

export function setTryonPhoto(photo: PickedPhoto): void {
  picked = photo;
}

export function getTryonPhoto(): PickedPhoto | null {
  return picked;
}
