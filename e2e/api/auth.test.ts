import { describe, expect, it } from "vitest";
import { TestUser } from "./client.ts";
import { waitForCode } from "./mail.ts";

// Confirmação de e-mail e recuperação de senha por código de 6 dígitos, como
// o app faz. Os e-mails do Supabase local caem no Mailpit.

const newEmail = () => `auth-${crypto.randomUUID()}@vesto.test`;
const PASSWORD = "senha-de-teste-123";

describe("confirmação de e-mail", () => {
  it("o cadastro não abre sessão e o login é barrado até confirmar", async () => {
    const email = newEmail();
    const client = TestUser.anonymousClient();
    const signUp = await client.auth.signUp({ email, password: PASSWORD });
    expect(signUp.error).toBeNull();
    expect(signUp.data.session).toBeNull();

    const login = await client.auth.signInWithPassword({ email, password: PASSWORD });
    expect(login.error?.code).toBe("email_not_confirmed");
  });

  it("recusa código errado e aceita o código do e-mail", async () => {
    const email = newEmail();
    const client = TestUser.anonymousClient();
    await client.auth.signUp({ email, password: PASSWORD });
    const code = await waitForCode(email);
    expect(code).toMatch(/^\d{6}$/);

    const wrong = await client.auth.verifyOtp({ email, token: code === "000000" ? "111111" : "000000", type: "signup" });
    expect(wrong.error).not.toBeNull();
    expect(wrong.data.session).toBeNull();

    const right = await client.auth.verifyOtp({ email, token: code, type: "signup" });
    expect(right.error).toBeNull();
    expect(right.data.user?.email_confirmed_at).toBeTruthy();
    expect(right.data.session).not.toBeNull();

    // Depois de confirmado, o login com senha funciona.
    const login = await TestUser.anonymousClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(login.data.session).not.toBeNull();
  });

  it("reenvia o código, e o novo código confirma a conta", async () => {
    const email = newEmail();
    const client = TestUser.anonymousClient();
    await client.auth.signUp({ email, password: PASSWORD });
    await waitForCode(email);
    await new Promise((resolve) => setTimeout(resolve, 1200));

    const since = new Date();
    const resend = await client.auth.resend({ type: "signup", email });
    expect(resend.error).toBeNull();
    const code = await waitForCode(email, since);
    const verified = await client.auth.verifyOtp({ email, token: code, type: "signup" });
    expect(verified.data.session).not.toBeNull();
  });
});

describe("recuperação de senha", () => {
  it("troca a senha com o código do e-mail", async () => {
    const user = await TestUser.createWithEmail();
    const client = TestUser.anonymousClient();
    await new Promise((resolve) => setTimeout(resolve, 1200));

    const since = new Date();
    const request = await client.auth.resetPasswordForEmail(user.email);
    expect(request.error).toBeNull();
    const code = await waitForCode(user.email, since);

    const verified = await client.auth.verifyOtp({ email: user.email, token: code, type: "recovery" });
    expect(verified.error).toBeNull();
    const update = await client.auth.updateUser({ password: "senha-nova-456" });
    expect(update.error).toBeNull();

    const fresh = TestUser.anonymousClient();
    expect((await fresh.auth.signInWithPassword({ email: user.email, password: "senha-nova-456" })).data.session).not.toBeNull();
    expect((await fresh.auth.signInWithPassword({ email: user.email, password: user.password })).error).not.toBeNull();
  });

  it("não revela se o e-mail tem conta", async () => {
    const client = TestUser.anonymousClient();
    const unknown = await client.auth.resetPasswordForEmail(newEmail());
    expect(unknown.error).toBeNull();
  });

  it("recusa código de recuperação errado", async () => {
    const user = await TestUser.createWithEmail();
    const client = TestUser.anonymousClient();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await client.auth.resetPasswordForEmail(user.email);
    const wrong = await client.auth.verifyOtp({ email: user.email, token: "000000", type: "recovery" });
    expect(wrong.error).not.toBeNull();
    expect(wrong.data.session).toBeNull();
  });
});
