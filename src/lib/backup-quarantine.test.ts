import { describe, expect, it } from "vitest";
import {
  QUARANTINED_BACKUP_IDS,
  QUARANTINED_BACKUP_PATHS,
  assertBackupNotQuarantined,
  assertBackupPathNotQuarantined,
  isQuarantinedBackup,
  isQuarantinedBackupId,
  isQuarantinedBackupPath,
} from "./backup-quarantine";

describe("backup-quarantine", () => {
  it("bloqueia os seis caminhos em quarentena (com ou sem barra inicial)", () => {
    expect(QUARANTINED_BACKUP_PATHS).toHaveLength(6);
    for (const p of QUARANTINED_BACKUP_PATHS) {
      expect(isQuarantinedBackupPath(p)).toBe(true);
      expect(isQuarantinedBackupPath(`/${p}`)).toBe(true);
      expect(() => assertBackupPathNotQuarantined(p)).toThrow(/bloqueado/i);
    }
  });

  it("bloqueia os seis IDs em quarentena mesmo se o path for alterado", () => {
    expect(QUARANTINED_BACKUP_IDS).toHaveLength(6);
    const alteredPath = "ffac6dc1-99ea-40ab-8b4e-2fcfbf40daf9/outro-caminho.json";
    for (const id of QUARANTINED_BACKUP_IDS) {
      expect(isQuarantinedBackupId(id)).toBe(true);
      expect(isQuarantinedBackupId(id.toUpperCase())).toBe(true);
      expect(isQuarantinedBackup({ id, path: alteredPath })).toBe(true);
      expect(() => assertBackupNotQuarantined({ id, path: alteredPath })).toThrow(/bloqueado/i);
    }
  });

  it("bloqueia se outro registro tiver o campo path adulterado para apontar a um arquivo em quarentena", () => {
    const otherId = "8807895b-de93-453f-a2e9-b2abde597c8f";
    for (const p of QUARANTINED_BACKUP_PATHS) {
      expect(isQuarantinedBackup({ id: otherId, path: p })).toBe(true);
      expect(() => assertBackupNotQuarantined({ id: otherId, path: p })).toThrow(/bloqueado/i);
    }
  });

  it("permite IDs e caminhos normais de backup", () => {
    const normalId = "8807895b-de93-453f-a2e9-b2abde597c8f";
    const normal = "f661e58f-5d20-45a4-b870-691fa8977400/4aff3941-afde-44c1-b8e7-06acd2cbec1f.json";
    expect(isQuarantinedBackupId(normalId)).toBe(false);
    expect(isQuarantinedBackupPath(normal)).toBe(false);
    expect(isQuarantinedBackupPath(null)).toBe(false);
    expect(isQuarantinedBackup({ id: normalId, path: normal })).toBe(false);
    expect(() => assertBackupNotQuarantined({ id: normalId, path: normal })).not.toThrow();
  });
});