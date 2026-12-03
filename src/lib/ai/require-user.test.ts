import { describe, expect, it, vi } from "vitest";
import { requireUser, type TokenVerifier } from "@/lib/ai/require-user.server";

const VALID = "token-valido";
// Simula o servidor de autenticação: só o token válido é aceito.
const verifier: TokenVerifier = async (t) => (t === VALID ? "user-a" : null);

function req(auth?: string) {
  const headers = new Headers();
  if (auth !== undefined) headers.set("authorization", auth);
  return new Request("http://x/api/ai-extract", { method: "POST", headers });
}

describe("requireUser", () => {
  const casos: Array<[string, string | undefined]> = [
    ["sem token", undefined],
    ["Bearer x", "Bearer x"],
    ["token expirado", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.expirado"],
    ["token adulterado", `Bearer ${VALID}-adulterado`],
    ["Bearer vazio", "Bearer "],
  ];
  for (const [nome, auth] of casos) {
    it(`responde 401 para ${nome}`, async () => {
      const r = await requireUser(req(auth), verifier);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.response.status).toBe(401);
        expect(await r.response.text()).toBe("Unauthorized");
      }
    });
  }

  it("responde 401 se a verificação falhar com erro", async () => {
    const r = await requireUser(req(`Bearer ${VALID}`), async () => {
      throw new Error("falha interna");
    });
    expect(r.ok).toBe(false);
  });

  it("aceita sessão válida", async () => {
    const r = await requireUser(req(`Bearer ${VALID}`), verifier);
    expect(r).toMatchObject({ ok: true, userId: "user-a" });
  });

  it("não chama o Gateway de IA quando recusa", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await requireUser(req("Bearer x"), verifier);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
