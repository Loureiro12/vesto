// Revogação do "Entrar com a Apple" ao excluir a conta, como a Apple pede.
// O app envia um código de autorização novo; aqui ele é trocado por um token,
// que é revogado em seguida. Sem os secrets APPLE_*, nada é feito.

type Env = { get(name: string): string | undefined };

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** O "client secret" da Apple é um JWT ES256 assinado com a chave .p8. */
async function clientSecret(teamId: string, keyId: string, clientId: string, privateKey: string): Promise<string> {
  const pem = privateKey.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: "ES256", kid: keyId })}.${encode({ iss: teamId, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: clientId })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(new Uint8Array(signature))}`;
}

/** Devolve true quando a Apple confirmou a revogação. Lança em caso de recusa. */
export async function revokeAppleToken(authorizationCode: string, env: Env): Promise<boolean> {
  const teamId = env.get("APPLE_TEAM_ID");
  const keyId = env.get("APPLE_KEY_ID");
  const clientId = env.get("APPLE_CLIENT_ID");
  const privateKey = env.get("APPLE_PRIVATE_KEY");
  if (!teamId || !keyId || !clientId || !privateKey) return false;

  const base = env.get("APPLE_BASE_URL") ?? "https://appleid.apple.com";
  const credentials = { client_id: clientId, client_secret: await clientSecret(teamId, keyId, clientId, privateKey) };
  const post = (path: string, fields: Record<string, string>) =>
    fetch(`${base}${path}`, {
      method: "POST",
      body: new URLSearchParams({ ...credentials, ...fields }),
      signal: AbortSignal.timeout(8000),
    });

  const exchange = await post("/auth/token", { grant_type: "authorization_code", code: authorizationCode });
  if (!exchange.ok) throw new Error(`Apple /auth/token respondeu ${exchange.status}`);
  const token = (await exchange.json()) as { refresh_token?: string; access_token?: string };
  const value = token.refresh_token ?? token.access_token;
  if (!value) throw new Error("Apple /auth/token não devolveu token");
  const revoke = await post("/auth/revoke", { token: value, token_type_hint: token.refresh_token ? "refresh_token" : "access_token" });
  if (!revoke.ok) throw new Error(`Apple /auth/revoke respondeu ${revoke.status}`);
  return true;
}
