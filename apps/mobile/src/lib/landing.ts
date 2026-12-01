// Depois de criar a conta, o primeiro destino é o guarda-roupa vazio (tela 13),
// não o Início. A troca do grupo de rotas é assíncrona, então o Início consome
// este aviso ao montar.
let pending = false;

export function landOnWardrobe(): void {
  pending = true;
}

export function consumeLanding(): boolean {
  const value = pending;
  pending = false;
  return value;
}
