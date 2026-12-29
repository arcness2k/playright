import {
  decodeSongText,
  FOLDER_SKIPPED_REASONS,
  folderScanComplete,
  type FolderFile,
  type FolderScan,
  type SkippedItem,
} from "./folder";

/**
 * Varredura da pasta vinculada: entra a árvore de entradas, sai a
 * lista de .txt lidos e o que foi ignorado, item a item com motivo.
 *
 * Resiliente por entrada, de propósito: pasta de verdade tem subpasta
 * sem permissão, link quebrado, arquivo travado por outro programa,
 * pasta sincronizada com nuvem. Nada disso pode derrubar a leitura
 * inteira — o que não der para ler é ignorado e contado, o resto
 * entra. Só falha total se a própria raiz for ilegível, e aí o erro
 * sobe com o motivo (describeFolderError) em vez de virar um
 * "não consegui" mudo.
 *
 * Ignorado não é tudo igual: oculto é escolha (não entra, não
 * preocupa); subpasta sem acesso, profundidade e limite deixam um
 * pedaço da pasta sem verificação, e isso vai em
 * `unverifiablePrefixes` para a reconciliação não marcar como "fora
 * da pasta" música que talvez só não deu para enxergar. Arquivo
 * grande, vazio ou ilegível existe — vai em `skippedItems` pelo
 * caminho dele, e a reconciliação trata esse caminho como
 * não-verificável. Arquivo que não é .txt nem conta: não é cifra.
 *
 * As entradas são estruturais mínimas: o adaptador do navegador
 * (folderAccess.ts) entrega os handles de verdade, o desktop entrega
 * a leitura nativa, e o teste entrega entradas simuladas.
 */

export interface FolderFileEntry {
  kind: "file";
  name: string;
  getFile: () => Promise<Pick<File, "size" | "lastModified" | "arrayBuffer">>;
}

export interface FolderDirectoryEntry {
  kind: "directory";
  name: string;
  values: () => AsyncIterable<FolderEntry>;
}

export type FolderEntry = FolderFileEntry | FolderDirectoryEntry;

/** Arquivo de cifra é texto: acima disso não é cifra, é engano. */
export const MAX_FOLDER_FILE_BYTES = 2_000_000;
/** Teto de sanidade: pasta de cifras não tem milhares de arquivos. */
export const MAX_FOLDER_FILES = 2000;
/** Subpastas dentro de subpastas: além disso não é organização. */
export const MAX_FOLDER_DEPTH = 10;

/**
 * Cache de leitura entre uma varredura e outra, pelo caminho: se
 * tamanho e modificação batem, o texto é o mesmo e reler é desperdício
 * (pasta sincronizada, arquivo grande, releitura a cada foco). Quem
 * guarda o mapa é o adaptador; a varredura só consulta e atualiza.
 * Sem poda de propósito: caminho que sumiu pode voltar, e o mapa é
 * do tamanho da pasta, não do tempo de uso.
 */
export type FolderReadCache = Map<
  string,
  { size: number; lastModified: number; text: string }
>;

export interface ScanFolderOptions {
  /** Chamado a cada arquivo lido, com a contagem até aqui. */
  onProgress?: (read: number) => void;
  cache?: FolderReadCache;
}

interface ScanState {
  files: FolderFile[];
  skippedItems: SkippedItem[];
  unverifiablePrefixes: Set<string>;
  read: number;
  onProgress?: (read: number) => void;
  cache?: FolderReadCache;
}

function skip(state: ScanState, path: string, reason: string): void {
  state.skippedItems.push({ path, reason });
}

/** Progresso é observador: se ele quebra, a leitura não quebra junto. */
function reportProgress(state: ScanState): void {
  state.read += 1;
  try {
    state.onProgress?.(state.read);
  } catch {
    // A tela que se vire com o próprio erro; a pasta já foi lida.
  }
}

async function scanDirectory(
  directory: FolderDirectoryEntry,
  prefix: string,
  depth: number,
  state: ScanState,
): Promise<void> {
  try {
    for await (const entry of directory.values()) {
      await scanEntry(entry, prefix, depth, state);
    }
  } catch (error) {
    // Iterar esta pasta falhou. Na raiz, é falha total e o motivo
    // sobe; numa subpasta, ela fica não-verificável e o resto da
    // pasta entra, inclusive o que já foi lido antes da falha.
    if (depth === 0) throw error;
    skip(
      state,
      prefix,
      `${FOLDER_SKIPPED_REASONS.unreadableFolder} (${describeFolderError(error)})`,
    );
    state.unverifiablePrefixes.add(prefix);
  }
}

async function scanEntry(
  entry: FolderEntry,
  prefix: string,
  depth: number,
  state: ScanState,
): Promise<void> {
  let path: string | null = null;
  try {
    path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.name.startsWith(".")) {
      // Oculto não entra nem é descido: .git e companhia não são
      // repertório. Um item só, pela pasta ou arquivo oculto.
      skip(state, path, FOLDER_SKIPPED_REASONS.hidden);
      return;
    }
    if (entry.kind === "directory") {
      if (depth >= MAX_FOLDER_DEPTH) {
        skip(state, path, FOLDER_SKIPPED_REASONS.tooDeep);
        state.unverifiablePrefixes.add(path);
        return;
      }
      await scanDirectory(entry, path, depth + 1, state);
      return;
    }
    if (entry.kind !== "file") {
      // Tipo de entrada que não é arquivo nem pasta: não dá para
      // ler, mas também não derruba a leitura.
      skip(state, path, FOLDER_SKIPPED_REASONS.unknownKind);
      return;
    }
    if (!/\.txt$/i.test(entry.name)) return;
    if (state.files.length >= MAX_FOLDER_FILES) {
      skip(state, path, FOLDER_SKIPPED_REASONS.fileLimit);
      // Daqui em diante nada mais é verificável: o resto da pasta
      // pode ter qualquer coisa que esta leitura não enxergou.
      state.unverifiablePrefixes.add("");
      return;
    }
    await readFile(entry, path, state);
  } catch (error) {
    // Entrada quebrada (nome ilegível, handle inválido): conta e
    // segue — as irmãs não têm culpa. Sem caminho conhecido, o
    // pedaço não-verificável é a pasta onde ela estava ("" na raiz:
    // pode ser qualquer coisa).
    skip(
      state,
      path ?? prefix,
      `${FOLDER_SKIPPED_REASONS.unreadable} (${describeFolderError(error)})`,
    );
    if (path === null) state.unverifiablePrefixes.add(prefix);
  }
}

async function readFile(
  entry: FolderFileEntry,
  path: string,
  state: ScanState,
): Promise<void> {
  let file: Pick<File, "size" | "lastModified" | "arrayBuffer">;
  try {
    file = await entry.getFile();
  } catch (error) {
    skip(
      state,
      path,
      `${FOLDER_SKIPPED_REASONS.unreadable} (${describeFolderError(error)})`,
    );
    return;
  }
  if (file.size > MAX_FOLDER_FILE_BYTES) {
    skip(state, path, FOLDER_SKIPPED_REASONS.tooLarge);
    return;
  }
  const lastModified =
    typeof file.lastModified === "number" ? file.lastModified : undefined;

  // Cache pelo caminho, conferido por tamanho e modificação: bateu,
  // o texto é o mesmo e o arquivo nem é aberto.
  const cached = state.cache?.get(path);
  let text: string;
  if (
    cached &&
    lastModified !== undefined &&
    cached.size === file.size &&
    cached.lastModified === lastModified
  ) {
    text = cached.text;
  } else {
    try {
      text = decodeSongText(await file.arrayBuffer());
    } catch (error) {
      skip(
        state,
        path,
        `${FOLDER_SKIPPED_REASONS.unreadable} (${describeFolderError(error)})`,
      );
      return;
    }
    if (state.cache && lastModified !== undefined) {
      state.cache.set(path, { size: file.size, lastModified, text });
    }
  }

  if (!text.trim()) {
    skip(state, path, FOLDER_SKIPPED_REASONS.empty);
    return;
  }
  state.files.push({ path, text, size: file.size, lastModified });
  reportProgress(state);
}

/** Lê todos os .txt da pasta e subpastas, só leitura. */
export async function scanFolderTree(
  root: FolderDirectoryEntry,
  options: ScanFolderOptions = {},
): Promise<FolderScan> {
  const state: ScanState = {
    files: [],
    skippedItems: [],
    unverifiablePrefixes: new Set(),
    read: 0,
    onProgress: options.onProgress,
    cache: options.cache,
  };
  await scanDirectory(root, "", 0, state);
  state.files.sort((a, b) => a.path.localeCompare(b.path));
  const unverifiablePrefixes = [...state.unverifiablePrefixes];
  return {
    files: state.files,
    skippedItems: state.skippedItems,
    skipped: state.skippedItems.length,
    unverifiablePrefixes,
    complete: folderScanComplete(state.skippedItems, unverifiablePrefixes),
  };
}

/**
 * Motivo do erro em linguagem clara, com o nome/mensagem reais para
 * dar para diagnosticar — sem despejar stack trace na tela.
 * DOMException nem sempre é `instanceof Error`, então nome e mensagem
 * são lidos da forma do objeto, não da classe.
 */
export function describeFolderError(error: unknown): string {
  const record =
    error !== null && typeof error === "object"
      ? (error as { name?: unknown; message?: unknown })
      : null;
  const name =
    record && typeof record.name === "string" && record.name
      ? record.name
      : "Erro desconhecido";
  const message =
    record && typeof record.message === "string"
      ? record.message.trim().slice(0, 160)
      : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return `o navegador não deu permissão de leitura (${name})`;
    case "NotFoundError":
      return `a pasta não foi encontrada — pode ter sido movida ou apagada (${name})`;
    case "AbortError":
      return `a leitura foi interrompida (${name})`;
    case "InvalidStateError":
      return `o vínculo com a pasta não está mais válido (${name})`;
    default:
      return message
        ? `erro ao ler (${name}: ${message})`
        : `erro ao ler (${name})`;
  }
}
