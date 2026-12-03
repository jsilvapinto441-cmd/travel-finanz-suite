import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Validates a token server-side; returns the user id or null. Injectable for tests. */
export type TokenVerifier = (token: string) => Promise<string | null>;

const supabaseVerifier: TokenVerifier = async (token) => {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const supabase = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user.id;
};

export type RequireUserResult =
  | { ok: true; userId: string; token: string }
  | { ok: false; response: Response };

/**
 * Exige uma sessão real: o cabeçalho Bearer sozinho não basta, o token é
 * validado no servidor. Falha sempre com 401 genérico, sem detalhes internos.
 */
export async function requireUser(
  request: Request,
  verify: TokenVerifier = supabaseVerifier,
): Promise<RequireUserResult> {
  const unauthorized = (): RequireUserResult => ({
    ok: false,
    response: new Response("Unauthorized", { status: 401 }),
  });
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return unauthorized();
  const token = header.slice("Bearer ".length).trim();
  if (!token) return unauthorized();
  try {
    const userId = await verify(token);
    return userId ? { ok: true, userId, token } : unauthorized();
  } catch {
    return unauthorized();
  }
}
