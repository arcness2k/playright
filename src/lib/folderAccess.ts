import { decodeSongText, type FolderFile, type FolderScan } from "./folder";
import type {
  FolderHandle,
  FolderPermissionState,
  FolderSource,
} from "./folderSource";

/**
 * Adaptador do navegador para a pasta vinculada (File System Access),
 * atrás da interface de folderSource.ts. No .exe desktop, este arquivo
 * é substituído por leitura nativa com vigia; o resto do app não muda.
 *
 * Limites ditos com franqueza: só Chrome/Edge têm showDirectoryPicker;
 * Firefox/Safari caem no importar-uma-vez. A permissão de leitura pode
 * voltar a "pendente" quando o navegador fecha, e reconfirmar exige um
 * clique de quem usa — nenhum código contorna isso. Não há watch de pasta no
 * navegador: reler acontece ao abrir, ao voltar o foco para a aba e no
 * botão Atualizar. Só leitura, sempre: o app nunca escreve na pasta.
 *
 * Os tipos abaixo são mínimos de propósito: a lib.dom do TypeScript
 * ainda não cobre showDirectoryPicker nem queryPermission.
 */

interface FolderFileHandle {
  kind: "file";
  name: string;
  getFile: () => Promise<File>;
}

interface FolderDirectoryHandle {
  kind: "directory";
  name: string;
  values: () => AsyncIterable<FolderFileHandle | FolderDirectoryHandle>;
  queryPermission?: (options: {
    mode: "read";
  }) => Promise<FolderPermissionState>;
  requestPermission?: (options: {
    mode: "read";
  }) => Promise<FolderPermissionState>;
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    mode?: "read";
  }) => Promise<FolderDirectoryHandle>;
};

function folderLinkSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function"
  );
}

/** Ele escolhe a pasta uma vez, no seletor do próprio navegador. */
async function pickFolder(): Promise<FolderDirectoryHandle | null> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) return null;
  try {
    return await picker.call(window, { mode: "read" });
  } catch {
    // Cancelar o seletor não é erro: é mudar de ideia.
    return null;
  }
}

async function folderPermission(
  handle: FolderDirectoryHandle,
): Promise<FolderPermissionState> {
  if (!handle.queryPermission) return "granted";
  try {
    return await handle.queryPermission({ mode: "read" });
  } catch {
    return "prompt";
  }
}

/** Reconfirmar permissão exige gesto; chamar só de clique. */
async function requestFolderPermission(
  handle: FolderDirectoryHandle,
): Promise<FolderPermissionState> {
  if (!handle.requestPermission) return "granted";
  try {
    return await handle.requestPermission({ mode: "read" });
  } catch {
    return "denied";
  }
}

/** Arquivo de cifra é texto: acima disso não é cifra, é engano. */
const MAX_FILE_BYTES = 2_000_000;
/** Teto de sanidade: pasta de cifras não tem milhares de arquivos. */
const MAX_FILES = 2000;
const MAX_DEPTH = 10;

async function readDirectory(
  directory: FolderDirectoryHandle,
  prefix: string,
  depth: number,
  files: FolderFile[],
  counter: { skipped: number },
): Promise<void> {
  for await (const entry of directory.values()) {
    if (entry.name.startsWith(".")) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "directory") {
      if (depth < MAX_DEPTH)
        await readDirectory(entry, path, depth + 1, files, counter);
      continue;
    }
    if (!/\.txt$/i.test(entry.name)) continue;
    if (files.length >= MAX_FILES) {
      counter.skipped += 1;
      continue;
    }
    try {
      const file = await entry.getFile();
      if (file.size > MAX_FILE_BYTES) {
        counter.skipped += 1;
        continue;
      }
      const text = decodeSongText(await file.arrayBuffer());
      if (!text.trim()) {
        counter.skipped += 1;
        continue;
      }
      files.push({ path, text });
    } catch {
      counter.skipped += 1;
    }
  }
}

/** Lê todos os .txt da pasta e subpastas, só leitura. */
async function readFolder(handle: FolderDirectoryHandle): Promise<FolderScan> {
  const files: FolderFile[] = [];
  const counter = { skipped: 0 };
  await readDirectory(handle, "", 0, files, counter);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skipped: counter.skipped };
}

/**
 * Fallback honesto para navegador sem vínculo contínuo: selecionar a
 * pasta importa os .txt de uma vez (webkitdirectory). Sem handle, sem
 * releitura automática — a tela diz isso.
 */
async function scanImportedFolder(fileList: FileList): Promise<FolderScan> {
  const files: FolderFile[] = [];
  let skipped = 0;
  for (const file of Array.from(fileList)) {
    if (!/\.txt$/i.test(file.name)) continue;
    // webkitRelativePath vem "Pasta/sub/musica.txt": a identidade é o
    // caminho dentro da pasta, sem o nome dela na frente.
    const relative = file.webkitRelativePath || file.name;
    const path = relative.split("/").slice(1).join("/") || file.name;
    if (path.split("/").some((part) => part.startsWith("."))) continue;
    if (files.length >= MAX_FILES || file.size > MAX_FILE_BYTES) {
      skipped += 1;
      continue;
    }
    try {
      const text = decodeSongText(await file.arrayBuffer());
      if (!text.trim()) skipped += 1;
      else files.push({ path, text });
    } catch {
      skipped += 1;
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skipped };
}

/*
 * O handle persiste em IndexedDB (único lugar que guarda handle;
 * localStorage só guarda texto). Código próprio e pequeno, sem
 * dependência nova. No desktop, persistir vira guardar o caminho.
 */

const DB_NAME = "playright";
const STORE_NAME = "handles";
const HANDLE_KEY = "linked-folder";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idb<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(
        db.transaction(STORE_NAME, mode).objectStore(STORE_NAME),
      );
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** O adaptador do navegador, atrás da interface FolderSource. */
export const browserFolderSource: FolderSource = {
  supported: folderLinkSupported,
  pick: pickFolder,
  permission: (handle) => folderPermission(handle as FolderDirectoryHandle),
  requestPermission: (handle) =>
    requestFolderPermission(handle as FolderDirectoryHandle),
  read: (handle) => readFolder(handle as FolderDirectoryHandle),
  persist: async (handle) => {
    await idb("readwrite", (store) => store.put(handle, HANDLE_KEY));
  },
  restore: async () => {
    try {
      const handle = await idb<FolderHandle | undefined>("readonly", (store) =>
        store.get(HANDLE_KEY),
      );
      return handle ?? null;
    } catch {
      return null;
    }
  },
  forget: async () => {
    try {
      await idb("readwrite", (store) => store.delete(HANDLE_KEY));
    } catch {
      // Sem IndexedDB, o vínculo já não persistia mesmo.
    }
  },
  importOnce: scanImportedFolder,
};
