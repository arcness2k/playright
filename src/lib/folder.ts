import {
  guessTitleArtist,
  newSong,
  normalizeSongText,
  type Song,
} from "./songs";

/**
 * Pasta vinculada: salvou o .txt na pasta, a biblioteca acompanha.
 *
 * A identidade de uma música da pasta é o caminho relativo do arquivo
 * ("repertorio/musica.txt"), não o conteúdo — é isso que permite editar o
 * arquivo e a música atualizar no lugar, guardando tom, capo, fonte e
 * posição no setlist. Subpastas entram porque quem organiza cifra em
 * pasta organiza por subpasta; o caminho relativo é o que distingue
 * dois arquivos de mesmo nome.
 *
 * Este módulo é a reconciliação pura: entra a biblioteca e o que a
 * pasta tem agora, sai a biblioteca nova e o resumo do que mudou.
 * Ler a pasta de verdade (permissão, handle) mora em folderAccess.ts.
 */

export interface FolderFile {
  /** Caminho relativo à pasta vinculada, com "/" entre subpastas. */
  path: string;
  text: string;
}

export interface FolderScan {
  files: FolderFile[];
  /**
   * Entradas ignoradas na leitura: .txt vazio, ilegível ou grande
   * demais, subpasta sem acesso, entrada quebrada. O resto entra.
   */
  skipped: number;
}

export interface FolderSummary {
  added: number;
  updated: number;
  /** Música que já existia (manual ou renomeada) e passou a ser da pasta. */
  linked: number;
  /** Arquivo sumiu da pasta; a música fica, marcada fora da pasta. */
  missing: number;
  skipped: number;
}

export interface FolderReconcileResult {
  songs: Song[];
  summary: FolderSummary;
  /** Resumo em linguagem humana, ou null quando nada mudou (silêncio). */
  message: string | null;
}

function fallbackTitle(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.txt$/i, "");
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function folderSummaryMessage(summary: FolderSummary): string | null {
  const parts: string[] = [];
  if (summary.added > 0) parts.push(plural(summary.added, "nova", "novas"));
  if (summary.updated > 0)
    parts.push(plural(summary.updated, "atualizada", "atualizadas"));
  if (summary.linked > 0)
    parts.push(plural(summary.linked, "vinculada", "vinculadas"));
  if (summary.missing > 0)
    parts.push(plural(summary.missing, "fora da pasta", "fora da pasta"));
  if (parts.length === 0) return null;
  if (summary.skipped > 0)
    parts.push(plural(summary.skipped, "ignorada", "ignoradas"));
  return `Pasta lida: ${parts.join(", ")}.`;
}

/**
 * Reconcilia a biblioteca com o conteúdo atual da pasta.
 *
 * - Arquivo novo entra como música nova, no padrão de exibição.
 * - Arquivo editado atualiza texto/título/artista da música e
 *   preserva tom, capo, exibição e setlist (o id não muda).
 * - Arquivo renomeado: o caminho novo não é conhecido, mas o conteúdo
 *   idêntico denuncia a mesma música — ela é reaproveitada com o
 *   caminho novo, sem duplicar nem perder configuração. O mesmo vale
 *   para música colada/aberta à mão com o mesmo conteúdo: ela passa a
 *   ser acompanhada pela pasta. Só reaproveita quem ainda não foi
 *   reivindicado nesta leitura, então dois arquivos idênticos na pasta
 *   continuam sendo duas músicas.
 * - Arquivo apagado não apaga a música: ela fica na biblioteca,
 *   marcada fora da pasta. Apagar continua gesto de quem usa.
 * - `ignoredPaths`: caminho apagado da biblioteca de propósito;
 *   a pasta não ressuscita o que foi tirado.
 * - `resetSource`: vínculo novo (outra pasta escolhida) — o caminho
 *   antigo não significa nada na pasta nova, então as músicas voltam a
 *   ser manuais antes de reconciliar, e o conteúdo idêntico as
 *   revincula preservando tudo.
 *
 * Nada mudou = mesma lista, mesma referência, mensagem null.
 */
export function reconcileFolder(
  songs: Song[],
  scan: FolderScan,
  options: { ignoredPaths?: ReadonlySet<string>; resetSource?: boolean } = {},
): FolderReconcileResult {
  const ignored = options.ignoredPaths ?? new Set<string>();
  const summary: FolderSummary = {
    added: 0,
    updated: 0,
    linked: 0,
    missing: 0,
    skipped: scan.skipped,
  };

  let working = songs;
  if (options.resetSource) {
    working = songs.map((song) =>
      song.folderPath === null && !song.folderMissing
        ? song
        : { ...song, folderPath: null, folderMissing: false },
    );
  }

  const files = [...scan.files]
    .filter((file) => !ignored.has(file.path))
    .sort((a, b) => a.path.localeCompare(b.path));
  const presentPaths = new Set(files.map((file) => file.path));

  const byPath = new Map<string, Song>();
  for (const song of working) {
    if (song.folderPath) byPath.set(song.folderPath, song);
  }
  const claimed = new Set<string>();
  const replacements = new Map<string, Song>();
  const additions: Song[] = [];

  for (const file of files) {
    const { title, artist } = guessTitleArtist(
      file.text,
      fallbackTitle(file.path),
    );
    const known = byPath.get(file.path);
    if (known && !claimed.has(known.id)) {
      claimed.add(known.id);
      const textChanged =
        normalizeSongText(known.text) !== normalizeSongText(file.text);
      if (textChanged || known.folderMissing) {
        replacements.set(known.id, {
          ...known,
          text: file.text,
          title,
          artist,
          folderMissing: false,
          updatedAt: Date.now(),
        });
        if (textChanged) summary.updated += 1;
      }
      continue;
    }

    // Caminho desconhecido: conteúdo idêntico a uma música ainda não
    // reivindicada é a mesma música — renomeada na pasta ou colada à
    // mão antes. Reaproveita, preservando configuração e setlist.
    const target = normalizeSongText(file.text);
    const twin = working.find(
      (song) =>
        !claimed.has(song.id) &&
        // Música de outro caminho que continua na pasta não é gêmea:
        // é outro arquivo com o mesmo conteúdo, e merece a sua.
        !(song.folderPath && presentPaths.has(song.folderPath)) &&
        normalizeSongText(song.text) === target,
    );
    if (twin) {
      claimed.add(twin.id);
      replacements.set(twin.id, {
        ...twin,
        folderPath: file.path,
        folderMissing: false,
        updatedAt: Date.now(),
      });
      summary.linked += 1;
      continue;
    }

    const song = newSong(file.text, fallbackTitle(file.path));
    song.folderPath = file.path;
    additions.push(song);
    claimed.add(song.id);
    summary.added += 1;
  }

  // Arquivo que sumiu: a música fica, marcada fora da pasta. Só conta
  // (e só avisa) na leitura em que sumiu; depois é estado, não notícia.
  for (const song of working) {
    if (
      song.folderPath &&
      !presentPaths.has(song.folderPath) &&
      !claimed.has(song.id) &&
      !song.folderMissing
    ) {
      replacements.set(song.id, { ...song, folderMissing: true });
      summary.missing += 1;
    }
  }

  if (replacements.size === 0 && additions.length === 0) {
    return {
      songs: options.resetSource ? working : songs,
      summary,
      message: folderSummaryMessage(summary),
    };
  }
  const next = [
    ...working.map((song) => replacements.get(song.id) ?? song),
    ...additions,
  ];
  return { songs: next, summary, message: folderSummaryMessage(summary) };
}

/** Desvincular não apaga música: elas só voltam a ser manuais. */
export function unlinkFolderSongs(songs: Song[]): Song[] {
  if (songs.every((song) => song.folderPath === null && !song.folderMissing))
    return songs;
  return songs.map((song) =>
    song.folderPath === null && !song.folderMissing
      ? song
      : { ...song, folderPath: null, folderMissing: false },
  );
}

/**
 * Cifra salva no Windows antigo pode vir em ANSI (windows-1252), não
 * UTF-8: tentar UTF-8 estrito e cair para 1252 salva os acentos em vez
 * de virar "�" na tela.
 */
export function decodeSongText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
