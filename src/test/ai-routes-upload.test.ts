import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_AUDIO_BYTES, MAX_DOCUMENT_BYTES } from "@/lib/ai/upload-validation.server";

// Login simulado: só "token-valido" é sessão real. Nada sai do sandbox.
const getUser = vi.fn(async (token: string) =>
  token === "token-valido"
    ? { data: { user: { id: "user-a" } }, error: null }
    : { data: { user: null }, error: { message: "invalid JWT" } },
);
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getUser } }) }));

import { Route as ExtractRoute } from "@/routes/api/ai-extract";
import { Route as TranscribeRoute } from "@/routes/api/ai-transcribe";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const handler = (route: unknown): Handler =>
  (route as { options: { server: { handlers: { POST: Handler } } } }).options.server.handlers.POST;
const extract = handler(ExtractRoute);
const transcribe = handler(TranscribeRoute);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  process.env["SUPABASE_URL"] = "https://fake.supabase.test";
  process.env["SUPABASE_PUBLISHABLE_KEY"] = "fake-publishable";
  process.env["LOVABLE_API_KEY"] = "fake-ai-key";
  getUser.mockClear();
  fetchMock = vi.fn(async (url: string) =>
    String(url).endsWith("/audio/transcriptions")
      ? Response.json({ text: "ok" })
      : Response.json({ choices: [{ message: { content: '{"module":"despesas","items":[]}' } }] }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const AUTH = "Bearer token-valido";
const bytesOf = (prefix: number[] | string, size: number): Uint8Array<ArrayBuffer> => {
  const head = typeof prefix === "string" ? [...prefix].map((c) => c.charCodeAt(0)) : prefix;
  const b = new Uint8Array(size);
  b.set(head.slice(0, size));
  return b;
};
const toB64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
const PDF = (size: number) => bytesOf("%PDF-1.7\n", size);
const WEBM = (size: number) => bytesOf([0x1a, 0x45, 0xdf, 0xa3], size);

function docRequest(file: { filename: string; mime: string; bytes: Uint8Array } | null, auth: string | undefined = AUTH, extra: Record<string, unknown> = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (auth) headers.set("authorization", auth);
  const body = JSON.stringify({ ...extra, ...(file ? { file: { filename: file.filename, mime: file.mime, base64: toB64(file.bytes) } } : {}) });
  return new Request("http://localhost/api/ai-extract", { method: "POST", headers, body });
}
function audioRequest(file: File | null, auth: string | undefined = AUTH) {
  const fd = new FormData();
  if (file) fd.append("file", file);
  const headers = new Headers();
  if (auth) headers.set("authorization", auth);
  return new Request("http://localhost/api/ai-transcribe", { method: "POST", headers, body: fd });
}
const audioFile = (bytes: Uint8Array<ArrayBuffer>, name = "audio.webm", type = "audio/webm") => new File([bytes], name, { type });

describe("documentos (/api/ai-extract)", () => {
  it("1. documento válido dentro do limite chega ao Gateway simulado", async () => {
    const res = await extract({ request: docRequest({ filename: "nota.pdf", mime: "application/pdf", bytes: PDF(1024) }) });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("documento exatamente com 10 MB é aceito", async () => {
    const res = await extract({ request: docRequest({ filename: "nota.pdf", mime: "application/pdf", bytes: PDF(MAX_DOCUMENT_BYTES) }) });
    expect(res.status).toBe(200);
  });

  it("2. documento acima de 10 MB → 413", async () => {
    const res = await extract({ request: docRequest({ filename: "nota.pdf", mime: "application/pdf", bytes: PDF(MAX_DOCUMENT_BYTES + 1) }) });
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("corpo muito grande com Content-Length falso é cortado na leitura → 413", async () => {
    const big = new Uint8Array(15 * 1024 * 1024).fill(0x41);
    const req = new Request("http://localhost/api/ai-extract", {
      method: "POST",
      headers: { authorization: AUTH, "content-type": "application/json", "content-length": "10" },
      body: big,
    });
    const res = await extract({ request: req });
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Content-Length declarado acima do limite → 413 sem ler o corpo", async () => {
    const req = new Request("http://localhost/api/ai-extract", {
      method: "POST",
      headers: { authorization: AUTH, "content-type": "application/json", "content-length": String(50 * 1024 * 1024) },
      body: "{}",
    });
    const res = await extract({ request: req });
    expect(res.status).toBe(413);
    expect(req.bodyUsed).toBe(false);
  });

  it("5. documento vazio → 400", async () => {
    const res = await extract({ request: docRequest({ filename: "nota.pdf", mime: "application/pdf", bytes: new Uint8Array(0) }) });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("6. MIME não permitido → 415", async () => {
    const res = await extract({ request: docRequest({ filename: "virus.exe", mime: "application/x-msdownload", bytes: bytesOf("MZ", 100) }) });
    expect(res.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("7. extensão incompatível com o MIME → 415", async () => {
    const res = await extract({ request: docRequest({ filename: "nota.exe", mime: "application/pdf", bytes: PDF(100) }) });
    expect(res.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("conteúdo que não é PDF declarado como PDF → 415", async () => {
    const res = await extract({ request: docRequest({ filename: "nota.pdf", mime: "application/pdf", bytes: bytesOf("MZ", 100) }) });
    expect(res.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("8. sem arquivo nem texto → 400", async () => {
    const res = await extract({ request: docRequest(null) });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("JSON malformado → 400", async () => {
    const req = new Request("http://localhost/api/ai-extract", { method: "POST", headers: { authorization: AUTH }, body: "{nao-json" });
    expect((await extract({ request: req })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("planilha enviada como texto (fluxo atual) continua funcionando", async () => {
    const res = await extract({ request: docRequest(null, AUTH, { text: "Descrição;Valor\nAluguel;1500" }) });
    expect(res.status).toBe(200);
  });

  it("imagem PNG válida continua funcionando", async () => {
    const png = bytesOf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 200);
    const res = await extract({ request: docRequest({ filename: "recibo.png", mime: "image/png", bytes: png }) });
    expect(res.status).toBe(200);
  });
});

describe("áudios (/api/ai-transcribe)", () => {
  it("3. áudio válido dentro de 25 MB chega ao Gateway simulado", async () => {
    const res = await transcribe({ request: audioRequest(audioFile(WEBM(2048))) });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("áudio do Safari (audio/mp4, .m4a) é aceito", async () => {
    const mp4 = bytesOf([0, 0, 0, 0x20, ...[..."ftypM4A "].map((c) => c.charCodeAt(0))], 500);
    const res = await transcribe({ request: audioRequest(audioFile(mp4, "audio.m4a", "audio/mp4")) });
    expect(res.status).toBe(200);
  });

  it("4. áudio acima de 25 MB → 413", async () => {
    const res = await transcribe({ request: audioRequest(audioFile(WEBM(MAX_AUDIO_BYTES + 1))) });
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("5. áudio vazio → 400", async () => {
    const res = await transcribe({ request: audioRequest(audioFile(new Uint8Array(0))) });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("6. MIME não permitido → 415", async () => {
    const res = await transcribe({ request: audioRequest(audioFile(bytesOf("MZ", 100), "x.exe", "application/x-msdownload")) });
    expect(res.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("7. extensão incompatível com o MIME → 415", async () => {
    const res = await transcribe({ request: audioRequest(audioFile(WEBM(100), "audio.exe", "audio/webm")) });
    expect(res.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("8. arquivo ausente → 400", async () => {
    const res = await transcribe({ request: audioRequest(null) });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("autenticação vem antes de tudo", () => {
  it("9/10. sem autenticação: 401, corpo não lido, sem validação nem Gateway (documento inválido)", async () => {
    const req = docRequest({ filename: "virus.exe", mime: "application/x-msdownload", bytes: bytesOf("MZ", 10) }, "");
    const res = await extract({ request: req });
    expect(res.status).toBe(401);
    expect(req.bodyUsed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("9/10. sem autenticação: 401 mesmo com áudio acima do limite, corpo não lido", async () => {
    const req = audioRequest(audioFile(WEBM(MAX_AUDIO_BYTES + 1)), "Bearer x");
    const res = await transcribe({ request: req });
    expect(res.status).toBe(401);
    expect(req.bodyUsed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
