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
  /** Tamanho em bytes, quando a leitura sabe (cache de releitura). */
  size?: number;
  /** Última modificação (ms), quando a leitura sabe. */
  lastModified?: number;
}

/** Uma entrada que a leitura ignorou, com o motivo em linguagem humana. */
export interface SkippedItem {
  /** Caminho relativo à pasta vinculada, com "/" entre subpastas. */
  path: string;
  reason: string;
}

/**
 * Motivos de ignorado, num lugar só: a varredura (folderScan.ts) e a
 * importação única (folderAccess.ts) dizem a mesma coisa com as
 * mesmas palavras, e `complete` se decide comparando com o oculto —
 * o único ignorado que é escolha, não falha de verificação.
 */
export const FOLDER_SKIPPED_REASONS = {
  hidden: "oculto (começa com ponto)",
  tooDeep: "profundidade excedida (subpasta funda demais)",
  fileLimit: "limite de arquivos da pasta atingido",
  tooLarge: "grande demais para ser cifra",
  empty: "vazio",
  unreadable: "ilegível",
  unreadableFolder: "subpasta sem acesso",
  unknownKind: "tipo de entrada desconhecido",
} as const;

export interface FolderScan {
  files: FolderFile[];
  /**
   * Entradas ignoradas na leitura, uma a uma com motivo: oculto,
   * .txt vazio, ilegível ou grande demais, subpasta sem acesso,
   * profundidade ou limite excedidos, entrada de tipo desconhecido.
   * Arquivo que não é .txt nem entra aqui: não é cifra.
   */
  skippedItems: SkippedItem[];
  /** Sempre `skippedItems.length` — contagem pronta para a tela. */
  skipped: number;
  /**
   * Prefixos de caminho que a leitura não conseguiu verificar:
   * subpasta sem acesso ou funda demais entram pelo caminho delas;
   * limite de arquivos entra como "" (não deu para verificar o
   * resto, seja lá onde esteja). Música ausente debaixo de um
   * prefixo destes não é "fora da pasta": é "não deu para saber".
   */
  unverifiablePrefixes: string[];
  /**
   * A leitura verificou a pasta inteira? Oculto ignorado de
   * propósito não tira a completude; qualquer coisa que não deu
   * para ler ou verificar, tira.
   */
  complete: boolean;
}

/** Completude de uma leitura, a partir do que ela ignorou. */
export function folderScanComplete(
  skippedItems: SkippedItem[],
  unverifiablePrefixes: string[],
): boolean {
  return (
    unverifiablePrefixes.length === 0 &&
    skippedItems.every((item) => item.reason === FOLDER_SKIPPED_REASONS.hidden)
  );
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
 * O caminho foi verificável nesta leitura? Não foi se ele próprio é
 * um item ignorado (o arquivo existe, mas não leu: grande, vazio,
 * ilegível — ausência não provada) ou se está debaixo de um prefixo
 * não-verificável. Prefixo "" cobre tudo; "a/b" cobre "a/b" e
 * "a/b/...", nunca "a/bc".
 */
function isVerifiablePath(
  path: string,
  skippedPaths: ReadonlySet<string>,
  unverifiablePrefixes: string[],
): boolean {
  if (skippedPaths.has(path)) return false;
  return !unverifiablePrefixes.some((rawPrefix) => {
    const prefix = rawPrefix.replace(/\/+$/, "");
    return prefix === "" || path === prefix || path.startsWith(`${prefix}/`);
  });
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
 *   marcada fora da pasta. Apagar continua gesto de quem usa. Mas
 *   ausência só vira marca quando o caminho foi verificável: subpasta
 *   sem acesso, profundidade, limite ou o próprio arquivo ilegível
 *   não provam que a música saiu da pasta, então nada é marcado —
 *   e quem já estava marcado continua marcado, sem contar de novo.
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
  // Leitura antiga, sem os campos novos, continua reconciliável:
  // sem itens nem prefixos, tudo é verificável como era antes.
  const skippedItems = scan.skippedItems ?? [];
  const unverifiablePrefixes = scan.unverifiablePrefixes ?? [];
  const summary: FolderSummary = {
    added: 0,
    updated: 0,
    linked: 0,
    missing: 0,
    skipped: scan.skippedItems ? skippedItems.length : (scan.skipped ?? 0),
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
  const skippedPaths = new Set(skippedItems.map((item) => item.path));

  const byPath = new Map<string, Song>();
  for (const song of working) {
    if (song.folderPath) byPath.set(song.folderPath, song);
  }
  const claimed = new Set<string>();
  const replacements = new Map<string, Song>();
  const additions: Song[] = [];

  // Gêmeas por conteúdo, sem quadrático: mapa de texto normalizado
  // para a fila de candidatas na ordem da biblioteca, montado na
  // primeira vez que um caminho desconhecido aparece. Música de
  // outro caminho que continua na pasta não é gêmea: é outro arquivo
  // com o mesmo conteúdo, e merece a sua — fora do mapa desde o
  // início. A fila anda por índice, sem shift.
  let twinQueues: Map<string, { candidates: Song[]; next: number }> | null =
    null;
  const takeTwin = (normalizedText: string): Song | undefined => {
    if (!twinQueues) {
      twinQueues = new Map();
      for (const song of working) {
        if (song.folderPath && presentPaths.has(song.folderPath)) continue;
        const key = normalizeSongText(song.text);
        const queue = twinQueues.get(key);
        if (queue) queue.candidates.push(song);
        else twinQueues.set(key, { candidates: [song], next: 0 });
      }
    }
    const queue = twinQueues.get(normalizedText);
    if (!queue) return undefined;
    while (
      queue.next < queue.candidates.length &&
      claimed.has(queue.candidates[queue.next].id)
    ) {
      queue.next += 1;
    }
    if (queue.next >= queue.candidates.length) return undefined;
    const twin = queue.candidates[queue.next];
    queue.next += 1;
    return twin;
  };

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
    const twin = takeTwin(normalizeSongText(file.text));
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
  // (e só avisa) na leitura em que sumiu; depois é estado, não
  // notícia. E só marca quando a ausência foi verificável — caminho
  // não-verificável mantém o estado como está, marcado ou não.
  for (const song of working) {
    if (
      song.folderPath &&
      !presentPaths.has(song.folderPath) &&
      !claimed.has(song.id) &&
      !song.folderMissing &&
      isVerifiablePath(song.folderPath, skippedPaths, unverifiablePrefixes)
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
