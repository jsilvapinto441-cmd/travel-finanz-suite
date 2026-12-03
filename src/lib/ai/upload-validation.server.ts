/**
 * Validação de arquivos enviados às rotas de IA, feita no servidor.
 * O tamanho é medido nos bytes realmente recebidos (nunca no valor declarado)
 * e a leitura do corpo é interrompida assim que passa do limite.
 */

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB
/** Texto extraído de planilhas/CSV no navegador. */
export const MAX_TEXT_BYTES = 10 * 1024 * 1024;
export const MAX_HINT_CHARS = 2000;
/** Documento em base64 ocupa ~4/3 do tamanho, mais o restante do JSON. */
export const MAX_EXTRACT_BODY_BYTES = Math.ceil((MAX_DOCUMENT_BYTES * 4) / 3) + 256 * 1024;
/** Áudio mais o envelope multipart. */
export const MAX_TRANSCRIBE_BODY_BYTES = MAX_AUDIO_BYTES + 256 * 1024;

export class UploadError extends Error {
  constructor(
    public status: 400 | 413 | 415,
    message: string,
  ) {
    super(message);
  }
  toResponse(): Response {
    return new Response(this.message, { status: this.status });
  }
}

type Format = { mime: string; aliases?: string[]; exts: string[]; sig: (b: Uint8Array) => boolean };

const at = (b: Uint8Array, offset: number, bytes: number[]) =>
  b.length >= offset + bytes.length && bytes.every((v, i) => b[offset + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const ftyp = (b: Uint8Array, brands: string[]) =>
  at(b, 4, ascii("ftyp")) && brands.some((br) => at(b, 8, ascii(br)));

/** Formatos aceitos hoje pela leitura de documentos (PDF e imagens). */
export const DOCUMENT_FORMATS: Format[] = [
  { mime: "application/pdf", exts: ["pdf"], sig: (b) => at(b, 0, ascii("%PDF-")) },
  { mime: "image/png", exts: ["png"], sig: (b) => at(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mime: "image/jpeg", aliases: ["image/jpg", "image/pjpeg"], exts: ["jpg", "jpeg", "jfif"], sig: (b) => at(b, 0, [0xff, 0xd8, 0xff]) },
  { mime: "image/webp", exts: ["webp"], sig: (b) => at(b, 0, ascii("RIFF")) && at(b, 8, ascii("WEBP")) },
  { mime: "image/gif", exts: ["gif"], sig: (b) => at(b, 0, ascii("GIF87a")) || at(b, 0, ascii("GIF89a")) },
  { mime: "image/heic", aliases: ["image/heif"], exts: ["heic", "heif"], sig: (b) => ftyp(b, ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"]) },
];

/** Formatos gravados pelo navegador (webm/mp4) e áudios comuns. */
export const AUDIO_FORMATS: Format[] = [
  { mime: "audio/webm", aliases: ["video/webm"], exts: ["webm"], sig: (b) => at(b, 0, [0x1a, 0x45, 0xdf, 0xa3]) },
  { mime: "audio/mp4", aliases: ["audio/x-m4a", "audio/m4a", "video/mp4"], exts: ["m4a", "mp4"], sig: (b) => at(b, 4, ascii("ftyp")) },
  { mime: "audio/mpeg", aliases: ["audio/mp3"], exts: ["mp3"], sig: (b) => at(b, 0, ascii("ID3")) || (b.length > 1 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { mime: "audio/wav", aliases: ["audio/x-wav", "audio/wave"], exts: ["wav"], sig: (b) => at(b, 0, ascii("RIFF")) && at(b, 8, ascii("WAVE")) },
  { mime: "audio/ogg", exts: ["ogg", "oga", "opus"], sig: (b) => at(b, 0, ascii("OggS")) },
];

/**
 * Confere MIME (lista fechada), extensão e assinatura real do arquivo.
 * Devolve o formato canônico ou lança UploadError.
 */
export function validateFile(
  bytes: Uint8Array,
  declaredMime: string,
  filename: string,
  formats: Format[],
  maxBytes: number,
): Format {
  if (bytes.byteLength === 0) throw new UploadError(400, "Arquivo vazio.");
  if (bytes.byteLength > maxBytes) throw new UploadError(413, "Arquivo acima do tamanho permitido.");
  const mime = declaredMime.split(";")[0].trim().toLowerCase();
  const format = formats.find((f) => f.mime === mime || f.aliases?.includes(mime));
  if (!format) throw new UploadError(415, "Formato de arquivo não permitido.");
  const ext = filename.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (!ext || !format.exts.includes(ext)) {
    throw new UploadError(415, "A extensão do arquivo não corresponde ao formato.");
  }
  if (!format.sig(bytes)) throw new UploadError(415, "O conteúdo do arquivo não corresponde ao formato.");
  return format;
}

/**
 * Lê o corpo com limite: recusa pelo Content-Length declarado quando ele já
 * passa do limite e, independentemente dele, conta os bytes recebidos e
 * interrompe a leitura ao ultrapassar o limite (o valor declarado não é confiável).
 */
export async function readBodyLimited(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new UploadError(413, "Requisição acima do tamanho permitido.");
  }
  const stream = request.body;
  if (!stream) throw new UploadError(400, "Requisição sem conteúdo.");
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new UploadError(413, "Requisição acima do tamanho permitido.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

function decodeBase64(b64: string): Uint8Array {
  const clean = b64.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) {
    throw new UploadError(400, "Arquivo malformado.");
  }
  try {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    throw new UploadError(400, "Arquivo malformado.");
  }
}

export type ExtractInput = {
  hint?: string;
  text?: string;
  file?: { filename: string; mime: string; base64: string };
};

/** Lê e valida o corpo de /api/ai-extract. */
export async function parseExtractRequest(request: Request): Promise<ExtractInput> {
  const raw = await readBodyLimited(request, MAX_EXTRACT_BODY_BYTES);
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new UploadError(400, "Requisição malformada.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new UploadError(400, "Requisição malformada.");
  }
  const b = body as Record<string, unknown>;
  const out: ExtractInput = {};

  if (b["hint"] !== undefined && b["hint"] !== null) {
    if (typeof b["hint"] !== "string" || b["hint"].length > MAX_HINT_CHARS) {
      throw new UploadError(400, "Requisição malformada.");
    }
    out.hint = b["hint"];
  }

  if (b["text"] !== undefined && b["text"] !== null) {
    if (typeof b["text"] !== "string") throw new UploadError(400, "Requisição malformada.");
    if (new TextEncoder().encode(b["text"]).byteLength > MAX_TEXT_BYTES) {
      throw new UploadError(413, "Conteúdo acima do tamanho permitido.");
    }
    if (b["text"].trim()) out.text = b["text"];
  }

  if (b["file"] !== undefined && b["file"] !== null) {
    const f = b["file"] as Record<string, unknown>;
    if (
      typeof f !== "object" ||
      typeof f["filename"] !== "string" ||
      typeof f["mime"] !== "string" ||
      typeof f["base64"] !== "string"
    ) {
      throw new UploadError(400, "Requisição malformada.");
    }
    const bytes = decodeBase64(f["base64"]);
    const format = validateFile(bytes, f["mime"], f["filename"], DOCUMENT_FORMATS, MAX_DOCUMENT_BYTES);
    out.file = { filename: f["filename"], mime: format.mime, base64: f["base64"].replace(/\s/g, "") };
  }

  if (!out.text && !out.file) {
    if (b["text"] !== undefined && b["file"] === undefined) throw new UploadError(400, "Arquivo vazio.");
    throw new UploadError(400, "Arquivo ausente.");
  }
  return out;
}

const AUDIO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

/** Lê e valida o corpo de /api/ai-transcribe. */
export async function parseTranscribeRequest(
  request: Request,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string; ext: string }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw new UploadError(400, "Requisição malformada.");
  }
  const raw = await readBodyLimited(request, MAX_TRANSCRIBE_BODY_BYTES);
  let form: FormData;
  try {
    form = await new Response(raw, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new UploadError(400, "Requisição malformada.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new UploadError(400, "Arquivo de áudio ausente.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = validateFile(bytes, file.type, file.name, AUDIO_FORMATS, MAX_AUDIO_BYTES);
  return { bytes, mime: format.mime, ext: AUDIO_EXT[format.mime] ?? "webm" };
}
