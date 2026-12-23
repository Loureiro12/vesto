import { describe, expect, it } from "vitest";
import { suggestEmail } from "./email.ts";

describe("suggestEmail", () => {
  it("corrige erros de digitação de provedores conhecidos", () => {
    expect(suggestEmail("joao@gmial.com")).toBe("joao@gmail.com");
    expect(suggestEmail("joao@gmail.con")).toBe("joao@gmail.com");
    expect(suggestEmail("joao@gmai.com")).toBe("joao@gmail.com");
    expect(suggestEmail("joao@gmaill.com")).toBe("joao@gmail.com");
    expect(suggestEmail("joao@hotmal.com")).toBe("joao@hotmail.com");
    expect(suggestEmail("joao@outlok.com")).toBe("joao@outlook.com");
    expect(suggestEmail("joao@yaho.com.br")).toBe("joao@yahoo.com.br");
    expect(suggestEmail("joao@iclod.com")).toBe("joao@icloud.com");
    expect(suggestEmail("joao@gmail.com.br")).toBe("joao@gmail.com");
    expect(suggestEmail("joao@gmail.co")).toBe("joao@gmail.com");
  });

  it("mantém o que vem antes do @ e ignora maiúsculas e espaços", () => {
    expect(suggestEmail("  Joao.Silva+teste@GMIAL.COM ")).toBe("Joao.Silva+teste@gmail.com");
  });

  it("não sugere nada para domínios certos ou desconhecidos", () => {
    for (const email of ["joao@gmail.com", "joao@hotmail.com.br", "joao@mail.com", "joao@ymail.com", "joao@me.com", "joao@empresa.com.br", "joao@appvesto.com.br", "joao@live.com.pt"]) {
      expect(suggestEmail(email)).toBeNull();
    }
  });

  it("não sugere nada para texto que ainda não é um e-mail", () => {
    for (const text of ["", "joao", "joao@", "@gmail.com"]) expect(suggestEmail(text)).toBeNull();
  });
});
