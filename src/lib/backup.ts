import { sanitizeSetlistWithReport } from "./setlist";
import {
  isThemeName,
  normalizeSongText,
  sanitizeSongsDetailed,
  type Song,
  type ThemeName,
} from "./songs";

/**
 * Backup da biblioteca em arquivo: a cópia que sai do navegador e
 * volta em outra máquina, ou depois de um recomeço do zero. Backup
 * não testado é esperança arquivada — por isso criar, serializar e
 * interpretar são funções puras com ida e volta testada.
 *
 * O arquivo é legível por gente (JSON indentado, campos nomeados):
 * quem abre no bloco de notas entende o que tem dentro e consegue
 * conferir antes de importar.
 */

export interface PlayRightBackup {
  app: "playright";
  version: 1;
  exportedAt: number;
  songs: Song[];
  setlist: string[];
  theme: ThemeName;
  ignoredPaths: string[];
  sidebarCollapsed: boolean;
}

/** O estado que vira backup; `exportedAt` entra só para teste. */
export interface BackupState {
  songs: readonly Song[];
  setlist: readonly string[];
  theme: ThemeName;
  ignoredPaths: Iterable<string>;
  sidebarCollapsed: boolean;
  exportedAt?: number;
}

export type ParseBackupResult =
  | { ok: true; backup: PlayRightBackup; dropped: number }
  | { ok: false; reason: string };

export interface MergeBackupCurrent {
  songs: readonly Song[];
  setlist: readonly string[];
  ignoredPaths: Iterable<string>;
}

export interface MergeBackupResult {
  songs: Song[];
  setlist: string[];
  ignoredPaths: string[];
  /** Músicas do backup que entraram como novas (no replace, todas). */
  added: number;
  /** Músicas existentes que o backup de fato alterou. */
  updated: number;
}

function copySong(song: Song): Song {
  return { ...song, display: { ...song.display } };
}

function uniqueStrings(values: Iterable<unknown>): {
  values: string[];
  dropped: number;
} {
  const seen = new Set<string>();
  const result: string[] = [];
  let dropped = 0;
  for (const value of values) {
    if (typeof value !== "string" || !value || seen.has(value)) {
      dropped += 1;
      continue;
    }
    seen.add(value);
    result.push(value);
  }
  return { values: result, dropped };
}

/**
 * Monta o backup já saneado: ids únicos, setlist só com música que
 * existe, caminhos ignorados únicos. O que sai daqui volta pela
 * importação sem descarte nenhum.
 */
export function createBackup(state: BackupState): PlayRightBackup {
  const songs = sanitizeSongsDetailed(state.songs).songs;
  const validIds = new Set(songs.map((song) => song.id));
  return {
    app: "playright",
    version: 1,
    exportedAt:
      typeof state.exportedAt === "number" && Number.isFinite(state.exportedAt)
        ? state.exportedAt
        : Date.now(),
    songs,
    setlist: sanitizeSetlistWithReport(state.setlist, validIds).setlist,
    theme: isThemeName(state.theme) ? state.theme : "escuro",
    ignoredPaths: uniqueStrings(state.ignoredPaths).values,
    sidebarCollapsed: state.sidebarCollapsed === true,
  };
}

export function serializeBackup(state: BackupState): string {
  return JSON.stringify(createBackup(state), null, 2);
}

/**
 * Interpreta um arquivo de backup sem tocar na biblioteca.
 *
 * Estrutura errada (não é JSON, não é do PlayRight, versão que este
 * app não conhece, músicas que não são lista) recusa com motivo —
 * importar metade em silêncio é pior que não importar. Dentro da
 * estrutura certa, o saneamento é o mesmo da leitura guardada e
 * cada descarte ou ajuste conta em `dropped`: música sem texto, id
 * regenerado, caminho duplicado, campo ajustado, id de setlist
 * inválido, tema inválido (volta ao escuro), caminho ignorado
 * repetido ou não-texto, lateral que não é sim/não.
 *
 * Id duplicado: a primeira música preserva o id, as seguintes
 * ganham id novo; o setlist que apontava para o id repetido fica
 * com a primeira, que é quem o id sempre nomeou.
 */
export function parseBackup(text: string): ParseBackupResult {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return {
      ok: false,
      reason:
        "O arquivo não é um backup válido: o conteúdo não é JSON legível.",
    };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      ok: false,
      reason:
        "O arquivo não é um backup do PlayRight: a estrutura não confere.",
    };
  }
  const record = value as Record<string, unknown>;
  if (record.app !== "playright") {
    return {
      ok: false,
      reason: "O arquivo não é um backup do PlayRight.",
    };
  }
  if (record.version !== 1) {
    return {
      ok: false,
      reason: `Versão de backup não suportada: ${JSON.stringify(record.version) ?? "ausente"}. Este PlayRight lê a versão 1.`,
    };
  }
  if (!Array.isArray(record.songs)) {
    return {
      ok: false,
      reason: "O backup está corrompido: a lista de músicas não é uma lista.",
    };
  }
  if ("setlist" in record && !Array.isArray(record.setlist)) {
    return {
      ok: false,
      reason: "O backup está corrompido: o setlist não é uma lista.",
    };
  }
  if ("ignoredPaths" in record && !Array.isArray(record.ignoredPaths)) {
    return {
      ok: false,
      reason:
        "O backup está corrompido: os caminhos ignorados não são uma lista.",
    };
  }

  const songsReport = sanitizeSongsDetailed(record.songs);
  const songs = songsReport.songs;
  const validIds = new Set(songs.map((song) => song.id));
  const setlistReport = Array.isArray(record.setlist)
    ? sanitizeSetlistWithReport(record.setlist, validIds)
    : { setlist: [] as string[], dropped: 1 };
  const ignored = Array.isArray(record.ignoredPaths)
    ? uniqueStrings(record.ignoredPaths)
    : { values: [] as string[], dropped: 1 };

  let dropped =
    songsReport.dropped +
    songsReport.regeneratedIds +
    songsReport.duplicatePaths +
    songsReport.altered +
    setlistReport.dropped +
    ignored.dropped;

  const theme: ThemeName = isThemeName(record.theme) ? record.theme : "escuro";
  if (!isThemeName(record.theme)) dropped += 1;

  const sidebarCollapsed = record.sidebarCollapsed === true;
  if (typeof record.sidebarCollapsed !== "boolean") dropped += 1;

  const exportedAt =
    typeof record.exportedAt === "number" &&
    Number.isFinite(record.exportedAt) &&
    record.exportedAt >= 0
      ? record.exportedAt
      : 0;
  if (exportedAt !== record.exportedAt) dropped += 1;

  return {
    ok: true,
    dropped,
    backup: {
      app: "playright",
      version: 1,
      exportedAt,
      songs,
      setlist: setlistReport.setlist,
      theme,
      ignoredPaths: ignored.values,
      sidebarCollapsed,
    },
  };
}

/**
 * Junta o backup à biblioteca atual (`merge`) ou troca tudo por ele
 * (`replace`). Tema e lateral não entram aqui: são preferência do
 * ambiente e quem importa decide se aplica os do backup.
 *
 * Merge nunca apaga nem duplica. Cada música do backup casa com uma
 * existente, nesta ordem de confiança: mesmo id, mesmo caminho na
 * pasta, mesmo texto normalizado. Casada, ela recebe as preparações
 * do backup (tom, capo, exibição); texto, título e artista só vêm
 * do backup quando as duas são manuais — música da pasta tem a
 * pasta como fonte, e o texto atual fica até a próxima leitura.
 * Música do backup sem par entra como nova, com o caminho de pasta
 * que tinha, para religar a pasta casar em vez de duplicar.
 *
 * Setlist do merge: o atual, na ordem (id de música que não existe
 * mais sai, como em qualquer saneamento), mais os ids novos do
 * backup na ordem dele. Caminhos ignorados: união, atuais primeiro.
 * Replace é exatamente o backup saneado, sem sobra do atual.
 */
export function mergeBackup(
  current: MergeBackupCurrent,
  backup: PlayRightBackup,
  mode: "merge" | "replace",
): MergeBackupResult {
  // O backup pode vir de parseBackup ou createBackup, já saneado;
  // sanear de novo é barato e fecha a porta para chamador descuidado.
  const clean = createBackup({
    songs: backup.songs,
    setlist: backup.setlist,
    theme: backup.theme,
    ignoredPaths: backup.ignoredPaths,
    sidebarCollapsed: backup.sidebarCollapsed,
    exportedAt: backup.exportedAt,
  });

  if (mode === "replace") {
    return {
      songs: clean.songs.map(copySong),
      setlist: [...clean.setlist],
      ignoredPaths: [...clean.ignoredPaths],
      added: clean.songs.length,
      updated: 0,
    };
  }

  const songs = current.songs.map(copySong);
  const claimed = new Set<number>();
  const matchOf = new Map<string, number>();

  const indexBy = (keyOf: (song: Song) => string | null) => {
    const index = new Map<string, number>();
    songs.forEach((song, position) => {
      const key = keyOf(song);
      if (key !== null && !index.has(key)) index.set(key, position);
    });
    return index;
  };
  const passes: ((song: Song) => string | null)[] = [
    (song) => song.id,
    (song) => song.folderPath,
    (song) => normalizeSongText(song.text) || null,
  ];
  for (const keyOf of passes) {
    const index = indexBy(keyOf);
    for (const incoming of clean.songs) {
      if (matchOf.has(incoming.id)) continue;
      const key = keyOf(incoming);
      if (key === null) continue;
      const position = index.get(key);
      if (position === undefined || claimed.has(position)) continue;
      claimed.add(position);
      matchOf.set(incoming.id, position);
    }
  }

  let added = 0;
  let updated = 0;
  const resultIdOf = new Map<string, string>();
  const usedIds = new Set(songs.map((song) => song.id));

  for (const incoming of clean.songs) {
    const position = matchOf.get(incoming.id);
    if (position === undefined) {
      const song = copySong(incoming);
      if (usedIds.has(song.id)) {
        // Id já ocupado por música que casou com outra do backup:
        // a nova entra com id próprio em vez de roubar o nome.
        let suffix = 2;
        let candidate = `${song.id}-${suffix}`;
        while (usedIds.has(candidate)) {
          suffix += 1;
          candidate = `${song.id}-${suffix}`;
        }
        song.id = candidate;
      }
      usedIds.add(song.id);
      resultIdOf.set(incoming.id, song.id);
      songs.push(song);
      added += 1;
      continue;
    }
    const existing = songs[position];
    resultIdOf.set(incoming.id, existing.id);
    const bothManual =
      existing.folderPath === null && incoming.folderPath === null;
    const merged: Song = {
      ...existing,
      title: bothManual ? incoming.title : existing.title,
      artist: bothManual ? incoming.artist : existing.artist,
      text: bothManual ? incoming.text : existing.text,
      tone: incoming.tone,
      capo: incoming.capo,
      display: { ...incoming.display },
    };
    if (JSON.stringify(merged) !== JSON.stringify(existing)) {
      merged.updatedAt = Math.max(existing.updatedAt, incoming.updatedAt);
      songs[position] = merged;
      updated += 1;
    }
  }

  const validIds = new Set(songs.map((song) => song.id));
  const setlist = sanitizeSetlistWithReport(current.setlist, validIds).setlist;
  for (const id of clean.setlist) {
    const resultId = resultIdOf.get(id);
    if (resultId && !setlist.includes(resultId)) setlist.push(resultId);
  }

  const ignoredPaths = uniqueStrings([
    ...current.ignoredPaths,
    ...clean.ignoredPaths,
  ]).values;

  return { songs, setlist, ignoredPaths, added, updated };
}
