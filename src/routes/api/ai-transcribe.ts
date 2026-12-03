import { createFileRoute } from "@tanstack/react-router";
import { LOVABLE_AI_BASE, getLovableApiKey } from "@/lib/ai/gateway.server";
import { requireUser } from "@/lib/ai/require-user.server";
import { parseTranscribeRequest, UploadError } from "@/lib/ai/upload-validation.server";

export const Route = createFileRoute("/api/ai-transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await requireUser(request);
        if (!auth.ok) return auth.response;
        let audio: { bytes: Uint8Array<ArrayBuffer>; mime: string; ext: string };
        try {
          audio = await parseTranscribeRequest(request);
        } catch (e) {
          if (e instanceof UploadError) return e.toResponse();
          return new Response("Requisição malformada.", { status: 400 });
        }

        const upstream = new FormData();
        upstream.append("model", "openai/gpt-4o-mini-transcribe");
        upstream.append("file", new Blob([audio.bytes], { type: audio.mime }), `audio.${audio.ext}`);

        const res = await fetch(`${LOVABLE_AI_BASE}/audio/transcriptions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${getLovableApiKey()}` },
          body: upstream,
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return new Response(`Falha na transcrição: ${t || res.statusText}`, {
            status: res.status,
          });
        }
        const data = (await res.json()) as { text?: string };
        return Response.json({ text: data.text ?? "" });
      },
    },
  },
});
