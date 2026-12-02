/**
 * Lista de caminhos de backup em quarentena (produção — 6 backups sob investigação).
 * Bloqueia leitura, download, exclusão, restauração e limpeza automática
 * nas operações administrativas do servidor que usam chave privilegiada.
 */
export const QUARANTINED_BACKUP_IDS: readonly string[] = [
  "3ce0d024-bebc-4084-8a04-8b7c1455dff2",
  "304c01cf-ec82-406a-ae77-6f614f3b4a38",
  "7727831d-ea56-410d-9e4c-abe8686160de",
  "d1c7f27b-3cc5-401d-ae5c-e2e189377165",
  "d26abdf4-b67a-4da3-9a31-f62e594a98bb",
  "f3a802c1-0c40-43c0-90e1-57940481d252",
];

export const QUARANTINED_BACKUP_PATHS: readonly string[] = [
  "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/3ce0d024-bebc-4084-8a04-8b7c1455dff2.json",
  "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/304c01cf-ec82-406a-ae77-6f614f3b4a38.json",
  "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/7727831d-ea56-410d-9e4c-abe8686160de.json",
  "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/d1c7f27b-3cc5-401d-ae5c-e2e189377165.json",
  "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/d26abdf4-b67a-4da3-9a31-f62e594a98bb.json",
  "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/f3a802c1-0c40-43c0-90e1-57940481d252.json",
];

const QUARANTINED_ID_SET = new Set(QUARANTINED_BACKUP_IDS.map((id) => id.toLowerCase()));
const QUARANTINED_SET = new Set(QUARANTINED_BACKUP_PATHS);

function normalizeId(id: string | null | undefined): string {
  return (id ?? "").trim().toLowerCase();
}

function normalizePath(path: string | null | undefined): string {
  return (path ?? "").trim().replace(/^\/+/, "");
}

export function isQuarantinedBackupId(id: string | null | undefined): boolean {
  const normalized = normalizeId(id);
  return normalized.length > 0 && QUARANTINED_ID_SET.has(normalized);
}

export function isQuarantinedBackupPath(path: string | null | undefined): boolean {
  const normalized = normalizePath(path);
  return normalized.length > 0 && QUARANTINED_SET.has(normalized);
}

export function isQuarantinedBackup(target: {
  id?: string | null;
  path?: string | null;
}): boolean {
  return isQuarantinedBackupId(target.id) || isQuarantinedBackupPath(target.path);
}

export function assertBackupNotQuarantined(target: {
  id?: string | null;
  path?: string | null;
}): void {
  if (isQuarantinedBackup(target)) {
    throw new Error("Este backup está bloqueado para análise e não pode ser acessado ou alterado.");
  }
}

export function assertBackupPathNotQuarantined(path: string | null | undefined): void {
  assertBackupNotQuarantined({ path });
}