/**
 * Estado guardado do vínculo, em texto: nome da pasta, última leitura
 * e caminhos apagados de propósito. O handle em si é do
 * adaptador (folderAccess.ts hoje, leitura nativa no desktop amanhã);
 * isto aqui é do app e sobrevive à troca de adaptador.
 */

const META_KEY = "playright-folder-meta-v1";
const IGNORED_KEY = "playright-folder-ignored-v1";

export interface FolderMeta {
  name: string;
  lastReadAt: number | null;
  skipped: number;
}

export function loadFolderMeta(): FolderMeta | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as Record<string, unknown>;
    if (typeof record.name !== "string" || !record.name) return null;
    return {
      name: record.name,
      lastReadAt:
        typeof record.lastReadAt === "number" ? record.lastReadAt : null,
      skipped: typeof record.skipped === "number" ? record.skipped : 0,
    };
  } catch {
    return null;
  }
}

export function saveFolderMeta(meta: FolderMeta | null): void {
  try {
    if (meta) localStorage.setItem(META_KEY, JSON.stringify(meta));
    else localStorage.removeItem(META_KEY);
  } catch {
    // Sem persistência, o estado vale só para esta sessão.
  }
}

/**
 * Caminhos apagados da biblioteca de propósito: a pasta não
 * ressuscita o que foi tirado. Desvincular limpa a lista.
 */
export function loadIgnoredPaths(): Set<string> {
  try {
    const raw = localStorage.getItem(IGNORED_KEY);
    if (!raw) return new Set();
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return new Set();
    return new Set(value.filter((item) => typeof item === "string"));
  } catch {
    return new Set();
  }
}

export function saveIgnoredPaths(paths: ReadonlySet<string>): void {
  try {
    localStorage.setItem(IGNORED_KEY, JSON.stringify([...paths]));
  } catch {
    // Sem persistência, apagar vale só até a próxima leitura.
  }
}

/** Recomeçar do zero: apaga nome/última leitura e caminhos ignorados. */
export function clearFolderStorage(): void {
  try {
    localStorage.removeItem(META_KEY);
    localStorage.removeItem(IGNORED_KEY);
  } catch {
    // Sem armazenamento, o estado em memória já foi limpo por quem chama.
  }
}
