/**
 * Persistência local com falha visível.
 *
 * Três regras governam este módulo:
 *
 * 1. Falha nunca é silenciosa. Escrita e remoção devolvem `boolean`
 *    para quem chama poder avisar; leitura de dado corrompido gera um
 *    aviso humano, consumido por `takeQuarantineNotices`.
 * 2. Dado corrompido não se sobrescreve sem quarentena. Antes de
 *    qualquer gravação futura por cima, o conteúdo original é copiado
 *    para uma chave própria (`playright-quarantine-v1`), deduplicado
 *    e limitado — recuperar na mão continua possível.
 * 3. Sem armazenamento (teste em Node, navegador bloqueando, cota
 *    cheia), tudo degrada sem lançar: leitura devolve ausência,
 *    escrita devolve `false`, quarentena vira só o aviso.
 *
 * O backend é injetável (`createStorage`) para teste sem DOM; as
 * funções soltas usam o `localStorage` resolvido a cada chamada.
 */

export const QUARANTINE_KEY = "playright-quarantine-v1";

/** Teto da quarentena: as entradas mais recentes ficam. */
export const QUARANTINE_LIMIT = 20;

/** O mínimo de um armazenamento chave→texto (o `localStorage` serve). */
export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface QuarantineEntry {
  /** Chave onde o dado corrompido estava guardado. */
  key: string;
  /** Conteúdo original, byte a byte como foi encontrado. */
  raw: string;
  /** O que estava errado, em frase humana (sem ponto final). */
  reason: string;
  quarantinedAt: number;
}

export interface PlayRightStorage {
  readStoredRaw(key: string): string | null;
  writeStored(key: string, value: string): boolean;
  removeStored(key: string): boolean;
  quarantineStored(key: string, raw: string, reason: string): void;
  takeQuarantineNotices(): string[];
}

export type ParsedStored =
  | { ok: true; value: unknown }
  | { ok: false; reason: "absent" | "invalid-json" };

/**
 * Interpreta o texto guardado sem tocar em armazenamento: ausência
 * (`null`) é diferente de lixo presente — só o segundo é corrupção.
 * Texto vazio presente conta como lixo, porque o app nunca grava
 * vazio: ausência de verdade é a chave não existir.
 */
export function parseStored(raw: string | null): ParsedStored {
  if (raw === null) return { ok: false, reason: "absent" };
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, reason: "invalid-json" };
  }
}

function isQuarantineEntry(value: unknown): value is QuarantineEntry {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.key === "string" &&
    typeof record.raw === "string" &&
    typeof record.reason === "string" &&
    typeof record.quarantinedAt === "number" &&
    Number.isFinite(record.quarantinedAt)
  );
}

/**
 * Acrescenta uma entrada à quarentena, pura e testável sem DOM:
 * entradas existentes inválidas saem, o mesmo `key` + `raw` não
 * entra duas vezes (reler o mesmo dado corrompido não infla a
 * lista) e o teto guarda as mais recentes.
 */
/** Só as entradas íntegras de uma quarentena guardada qualquer. */
export function sanitizeQuarantineList(existing: unknown): QuarantineEntry[] {
  return Array.isArray(existing) ? existing.filter(isQuarantineEntry) : [];
}

export function quarantineList(
  existing: unknown,
  entry: QuarantineEntry,
): QuarantineEntry[] {
  const list = sanitizeQuarantineList(existing);
  if (list.some((item) => item.key === entry.key && item.raw === entry.raw)) {
    return list.slice(-QUARANTINE_LIMIT);
  }
  return [...list, entry].slice(-QUARANTINE_LIMIT);
}

export function createStorage(
  backend: StorageBackend | null | undefined,
): PlayRightStorage {
  const notices: string[] = [];

  function readStoredRaw(key: string): string | null {
    try {
      const raw = backend?.getItem(key);
      return typeof raw === "string" ? raw : null;
    } catch {
      return null;
    }
  }

  function writeStored(key: string, value: string): boolean {
    if (!backend) return false;
    try {
      backend.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function removeStored(key: string): boolean {
    if (!backend) return false;
    try {
      backend.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function addNotice(notice: string): void {
    // A mesma corrupção relida várias vezes antes de o aviso ser
    // mostrado é um aviso só; depois de consumido, reler avisa de
    // novo — o dado continua corrompido até ser resolvido.
    if (!notices.includes(notice)) notices.push(notice);
  }

  function quarantineStored(key: string, raw: string, reason: string): void {
    try {
      const now = Date.now();
      const existingRaw = readStoredRaw(QUARANTINE_KEY);
      const existing = parseStored(existingRaw);
      let list: QuarantineEntry[] = [];
      if (existingRaw !== null && key !== QUARANTINE_KEY) {
        // A própria quarentena anterior está corrompida ou tem
        // entradas inválidas: ela também é dado e não some em
        // silêncio — entra como entrada antes da nova.
        const kept = existing.ok ? sanitizeQuarantineList(existing.value) : [];
        const intact =
          existing.ok &&
          Array.isArray(existing.value) &&
          kept.length === existing.value.length;
        if (!intact) {
          list = quarantineList(list, {
            key: QUARANTINE_KEY,
            raw: existingRaw,
            reason: "A quarentena anterior estava corrompida",
            quarantinedAt: now,
          });
        } else {
          list = kept;
        }
      }
      list = quarantineList(list, { key, raw, reason, quarantinedAt: now });
      const saved = writeStored(QUARANTINE_KEY, JSON.stringify(list));
      addNotice(
        saved
          ? `${reason}. O conteúdo original foi guardado em quarentena e não foi sobrescrito.`
          : `${reason}. Não foi possível guardar o conteúdo original em quarentena; ele não foi sobrescrito nesta leitura.`,
      );
    } catch {
      // Quarentena nunca lança: no pior caso, o aviso ainda sai.
      addNotice(
        `${reason}. Não foi possível guardar o conteúdo original em quarentena; ele não foi sobrescrito nesta leitura.`,
      );
    }
  }

  function takeQuarantineNotices(): string[] {
    return notices.splice(0, notices.length);
  }

  return {
    readStoredRaw,
    writeStored,
    removeStored,
    quarantineStored,
    takeQuarantineNotices,
  };
}

function defaultBackend(): StorageBackend | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Acessar o localStorage em si pode lançar (contexto bloqueado).
    return null;
  }
}

// Avisos do armazenamento padrão vivem fora das instâncias: cada
// chamada resolve o backend do momento, mas o aviso acumulado é um
// só, para quem mostra não perder nem duplicar.
const defaultNotices: string[] = [];

function withDefaultBackend(): PlayRightStorage {
  const storage = createStorage(defaultBackend());
  return {
    ...storage,
    quarantineStored(key, raw, reason) {
      storage.quarantineStored(key, raw, reason);
      for (const notice of storage.takeQuarantineNotices()) {
        if (!defaultNotices.includes(notice)) defaultNotices.push(notice);
      }
    },
    takeQuarantineNotices() {
      return defaultNotices.splice(0, defaultNotices.length);
    },
  };
}

export function readStoredRaw(key: string): string | null {
  return withDefaultBackend().readStoredRaw(key);
}

export function writeStored(key: string, value: string): boolean {
  return withDefaultBackend().writeStored(key, value);
}

export function removeStored(key: string): boolean {
  return withDefaultBackend().removeStored(key);
}

/**
 * Põe o dado corrompido em quarentena e acumula o aviso humano.
 * `reason` é uma frase sem ponto final dizendo o que estava errado
 * (ex.: "A biblioteca guardada tinha registros inválidos").
 */
export function quarantineStored(
  key: string,
  raw: string,
  reason: string,
): void {
  withDefaultBackend().quarantineStored(key, raw, reason);
}

/** Avisos acumulados desde a última chamada; chamar consome. */
export function takeQuarantineNotices(): string[] {
  return withDefaultBackend().takeQuarantineNotices();
}
