import {
  parseStored,
  quarantineStored,
  readStoredRaw,
  removeStored,
  writeStored,
} from "./storage";

/**
 * Estado guardado do vínculo, em texto: nome da pasta, última leitura
 * e caminhos apagados de propósito. O handle em si é do
 * adaptador (folderAccess.ts hoje, leitura nativa no desktop amanhã);
 * isto aqui é do app e sobrevive à troca de adaptador.
 *
 * Dado corrompido ou saneado com descarte vai para a quarentena com
 * o original intacto (ver storage.ts); ausência não gera aviso.
 * Gravação devolve `boolean`: `false` é falha para quem chama avisar.
 */

const META_KEY = "playright-folder-meta-v1";
const IGNORED_KEY = "playright-folder-ignored-v1";

export interface FolderMeta {
  name: string;
  lastReadAt: number | null;
  skipped: number;
}

export interface SanitizeFolderMetaReport {
  meta: FolderMeta | null;
  /** Campos presentes inválidos, ou estrutura que não era o vínculo. */
  altered: number;
}

/**
 * Campo ausente ganha padrão sem contar (formato antigo); campo
 * presente e inválido conta. Sem nome aproveitável não há vínculo
 * para mostrar: `meta` volta nulo.
 */
export function sanitizeFolderMetaWithReport(
  value: unknown,
): SanitizeFolderMetaReport {
  if (typeof value !== "object" || value === null) {
    return { meta: null, altered: 1 };
  }
  const record = value as Record<string, unknown>;
  if (typeof record.name !== "string" || !record.name) {
    return { meta: null, altered: 1 };
  }
  let altered = 0;
  const lastReadAt =
    typeof record.lastReadAt === "number" &&
    Number.isFinite(record.lastReadAt) &&
    record.lastReadAt >= 0
      ? record.lastReadAt
      : null;
  if (
    "lastReadAt" in record &&
    record.lastReadAt !== null &&
    lastReadAt !== record.lastReadAt
  )
    altered += 1;
  const skipped =
    typeof record.skipped === "number" &&
    Number.isFinite(record.skipped) &&
    record.skipped >= 0
      ? Math.floor(record.skipped)
      : 0;
  if ("skipped" in record && skipped !== record.skipped) altered += 1;
  return { meta: { name: record.name, lastReadAt, skipped }, altered };
}

export function loadFolderMeta(): FolderMeta | null {
  const raw = readStoredRaw(META_KEY);
  if (raw === null) return null;
  const parsed = parseStored(raw);
  if (!parsed.ok) {
    quarantineStored(
      META_KEY,
      raw,
      "O vínculo da pasta guardado estava corrompido e não pôde ser lido",
    );
    return null;
  }
  const report = sanitizeFolderMetaWithReport(parsed.value);
  if (report.altered > 0) {
    quarantineStored(
      META_KEY,
      raw,
      "O vínculo da pasta guardado tinha campo(s) inválido(s) e foi saneado",
    );
  }
  return report.meta;
}

/** `false` = não gravou; o estado vale só para esta sessão. */
export function saveFolderMeta(meta: FolderMeta | null): boolean {
  if (!meta) return removeStored(META_KEY);
  try {
    return writeStored(META_KEY, JSON.stringify(meta));
  } catch {
    return false;
  }
}

/**
 * Caminhos apagados da biblioteca de propósito: a pasta não
 * ressuscita o que foi tirado. Desvincular limpa a lista.
 *
 * Item que não é caminho (não-texto, vazio, duplicado) é descarte
 * do saneamento e manda o original para a quarentena.
 */
export function loadIgnoredPaths(): Set<string> {
  const raw = readStoredRaw(IGNORED_KEY);
  if (raw === null) return new Set();
  const parsed = parseStored(raw);
  if (!parsed.ok || !Array.isArray(parsed.value)) {
    quarantineStored(
      IGNORED_KEY,
      raw,
      "A lista de caminhos ignorados guardada estava corrompida e não pôde ser lida",
    );
    return new Set();
  }
  const paths = new Set<string>();
  let dropped = 0;
  for (const item of parsed.value) {
    if (typeof item !== "string" || !item || paths.has(item)) {
      dropped += 1;
      continue;
    }
    paths.add(item);
  }
  if (dropped > 0) {
    quarantineStored(
      IGNORED_KEY,
      raw,
      `A lista de caminhos ignorados guardada tinha ${dropped} item(ns) inválido(s) ou duplicado(s) e foi saneada`,
    );
  }
  return paths;
}

/** `false` = não gravou; apagar vale só até a próxima leitura. */
export function saveIgnoredPaths(paths: Iterable<string>): boolean {
  try {
    return writeStored(IGNORED_KEY, JSON.stringify([...paths]));
  } catch {
    return false;
  }
}

/**
 * Recomeçar do zero: apaga nome/última leitura e caminhos ignorados.
 * Tenta as duas chaves mesmo se uma falhar; `false` se alguma não
 * apagou.
 */
export function clearFolderStorage(): boolean {
  const results = [removeStored(META_KEY), removeStored(IGNORED_KEY)];
  return results.every(Boolean);
}
