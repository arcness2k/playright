import { decodeSongText, type FolderFile, type FolderScan } from "./folder";

/**
 * Varredura da pasta vinculada: entra a árvore de entradas, sai a
 * lista de .txt lidos e a contagem do que foi ignorado.
 *
 * Resiliente por entrada, de propósito: pasta de verdade tem subpasta
 * sem permissão, link quebrado, arquivo travado por outro programa,
 * pasta sincronizada com nuvem. Nada disso pode derrubar a leitura
 * inteira — o que não der para ler é ignorado e contado, o resto
 * entra. Só falha total se a própria raiz for ilegível, e aí o erro
 * sobe com o motivo (describeFolderError) em vez de virar um
 * "não consegui" mudo.
 *
 * As entradas são estruturais mínimas: o adaptador do navegador
 * (folderAccess.ts) entrega os handles de verdade, o desktop entrega
 * a leitura nativa, e o teste entrega entradas simuladas.
 */

export interface FolderFileEntry {
  kind: "file";
  name: string;
  getFile: () => Promise<Pick<File, "size" | "arrayBuffer">>;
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
const MAX_DEPTH = 10;

async function scanDirectory(
  directory: FolderDirectoryEntry,
  prefix: string,
  depth: number,
  files: FolderFile[],
  counter: { skipped: number },
): Promise<void> {
  try {
    for await (const entry of directory.values()) {
      try {
        await scanEntry(entry, prefix, depth, files, counter);
      } catch {
        // Entrada quebrada (nome ilegível, handle inválido): conta e
        // segue — as irmãs não têm culpa.
        counter.skipped += 1;
      }
    }
  } catch (error) {
    // Iterar esta pasta falhou. Na raiz, é falha total e o motivo
    // sobe; numa subpasta, ela é ignorada e o resto da pasta entra,
    // inclusive o que já foi lido antes da falha.
    if (depth === 0) throw error;
    counter.skipped += 1;
  }
}

async function scanEntry(
  entry: FolderEntry,
  prefix: string,
  depth: number,
  files: FolderFile[],
  counter: { skipped: number },
): Promise<void> {
  if (entry.name.startsWith(".")) return;
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.kind === "directory") {
    if (depth < MAX_DEPTH)
      await scanDirectory(entry, path, depth + 1, files, counter);
    return;
  }
  if (entry.kind !== "file") {
    // Tipo de entrada que não é arquivo nem pasta: não dá para ler,
    // mas também não derruba a leitura.
    counter.skipped += 1;
    return;
  }
  if (!/\.txt$/i.test(entry.name)) return;
  if (files.length >= MAX_FOLDER_FILES) {
    counter.skipped += 1;
    return;
  }
  try {
    const file = await entry.getFile();
    if (file.size > MAX_FOLDER_FILE_BYTES) {
      counter.skipped += 1;
      return;
    }
    const text = decodeSongText(await file.arrayBuffer());
    if (!text.trim()) {
      counter.skipped += 1;
      return;
    }
    files.push({ path, text });
  } catch {
    counter.skipped += 1;
  }
}

/** Lê todos os .txt da pasta e subpastas, só leitura. */
export async function scanFolderTree(
  root: FolderDirectoryEntry,
): Promise<FolderScan> {
  const files: FolderFile[] = [];
  const counter = { skipped: 0 };
  await scanDirectory(root, "", 0, files, counter);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skipped: counter.skipped };
}

/**
 * Motivo do erro em linguagem clara, com o nome/mensagem reais para
 * dar para diagnosticar — sem despejar stack trace na tela.
 */
export function describeFolderError(error: unknown): string {
  const name =
    error instanceof Error && error.name ? error.name : "Erro desconhecido";
  const message =
    error instanceof Error ? error.message.trim().slice(0, 160) : "";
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
