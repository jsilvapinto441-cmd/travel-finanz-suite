import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Simula o servidor de autenticação: só "token-valido" é uma sessão real.
const getUser = vi.fn(async (token: string) =>
  token === "token-valido"
    ? { data: { user: { id: "user-a" } }, error: null }
    : { data: { user: null }, error: { message: "invalid JWT" } },
);
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { getUser } }),
}));

import { Route as ExtractRoute } from "@/routes/api/ai-extract";
import { Route as TranscribeRoute } from "@/routes/api/ai-transcribe";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const handler = (route: unknown): Handler =>
  (route as { options: { server: { handlers: { POST: Handler } } } }).options.server.handlers.POST;
const extract = handler(ExtractRoute);
const transcribe = handler(TranscribeRoute);

const GATEWAY = "https://ai.gateway.lovable.dev/v1";
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env["SUPABASE_URL"] = "https://fake.supabase.test";
  process.env["SUPABASE_PUBLISHABLE_KEY"] = "fake-publishable";
  process.env["LOVABLE_API_KEY"] = "fake-ai-key";
  getUser.mockClear();
  fetchMock = vi.fn(async (url: string) =>
    String(url).endsWith("/audio/transcriptions")
      ? Response.json({ text: "transcrição simulada" })
      : Response.json({ choices: [{ message: { content: '{"module":"despesas","items":[]}' } }] }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Request cujo corpo registra se foi lido (processamento do arquivo). */
function makeRequest(kind: "json" | "form", auth?: string) {
  const headers = new Headers();
  if (auth !== undefined) headers.set("authorization", auth);
  let body: BodyInit;
  if (kind === "json") {
    headers.set("content-type", "application/json");
    body = JSON.stringify({ file: { filename: "ficticio.pdf", mime: "application/pdf", base64: "AAAA" } });
  } else {
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([1, 2, 3])], "ficticio.webm", { type: "audio/webm" }));
    body = fd;
  }
  const request = new Request("http://localhost/api/x", { method: "POST", headers, body });
  const json = vi.spyOn(request, "json");
  const formData = vi.spyOn(request, "formData");
  return { request, bodyRead: () => json.mock.calls.length + formData.mock.calls.length > 0 };
}

const invalidos: Array<[string, string | undefined]> = [
  ["sem Authorization", undefined],
  ["Bearer x", "Bearer x"],
  ["token expirado", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.expirado"],
  ["token adulterado", "Bearer token-valido-adulterado"],
];

const rotas = [
  { nome: "/api/ai-extract", run: extract, kind: "json" as const, endpoint: `${GATEWAY}/chat/completions` },
  { nome: "/api/ai-transcribe", run: transcribe, kind: "form" as const, endpoint: `${GATEWAY}/audio/transcriptions` },
];

for (const rota of rotas) {
  describe(rota.nome, () => {
    for (const [caso, auth] of invalidos) {
      it(`${caso}: 401, sem ler o arquivo e sem chamar o Gateway`, async () => {
        const { request, bodyRead } = makeRequest(rota.kind, auth);
        const res = await rota.run({ request });
        expect(res.status).toBe(401);
        expect(await res.text()).toBe("Unauthorized");
        expect(bodyRead()).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
      });
    }

    it("sessão válida chega ao Gateway (simulado), depois de autenticar", async () => {
      const { request, bodyRead } = makeRequest(rota.kind, "Bearer token-valido");
      const res = await rota.run({ request });
      expect(res.status).toBe(200);
      expect(getUser).toHaveBeenCalledWith("token-valido");
      expect(bodyRead()).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe(rota.endpoint);
      // ordem: validação da sessão antes da chamada ao Gateway
      expect(getUser.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    });
  });
}
