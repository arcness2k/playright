import {
  decodeSongText,
  FOLDER_SKIPPED_REASONS,
  folderScanComplete,
  type FolderFile,
  type FolderScan,
  type SkippedItem,
} from "./folder";
import {
  describeFolderError,
  MAX_FOLDER_DEPTH,
  MAX_FOLDER_FILE_BYTES,
  MAX_FOLDER_FILES,
  scanFolderTree,
  type FolderDirectoryEntry,
  type FolderReadCache,
} from "./folderScan";
import type {
  FolderHandle,
  FolderPermissionState,
  FolderPickResult,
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

interface FolderDirectoryHandle extends FolderDirectoryEntry {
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

/**
 * Cache de leitura do adaptador, entre uma leitura e outra e
 * compartilhado com a importação única: caminho com mesmo tamanho e
 * mesma modificação não é relido. Escolher outra pasta limpa o mapa —
 * caminho igual em pasta diferente não é o mesmo arquivo.
 */
const readCache: FolderReadCache = new Map();

function folderLinkSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function"
  );
}

/**
 * Cancelar o seletor é mudar de ideia (AbortError), não erro. Qualquer
 * outra falha é erro com motivo. Função pura, testável sem navegador.
 */
export function classifyPickError(
  error: unknown,
): Extract<FolderPickResult, { status: "cancelled" | "error" }> {
  const name =
    error !== null && typeof error === "object"
      ? (error as { name?: unknown }).name
      : undefined;
  if (name === "AbortError") return { status: "cancelled" };
  return { status: "error", reason: describeFolderError(error) };
}

/** Ele escolhe a pasta uma vez, no seletor do próprio navegador. */
async function pickFolder(): Promise<FolderPickResult> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) {
    return {
      status: "error",
      reason:
        "este navegador não sabe vincular pasta (sem seletor de pasta); importe a pasta uma vez",
    };
  }
  try {
    const handle = await picker.call(window, { mode: "read" });
    readCache.clear();
    return { status: "picked", handle };
  } catch (error) {
    return classifyPickError(error);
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

/**
 * Lê todos os .txt da pasta e subpastas, só leitura. A varredura em
 * si (resiliente por entrada) mora em folderScan.ts.
 */
function readFolder(
  handle: FolderDirectoryHandle,
  onProgress?: (read: number) => void,
): Promise<FolderScan> {
  return scanFolderTree(handle, { onProgress, cache: readCache });
}

/**
 * Fallback honesto para navegador sem vínculo contínuo: selecionar a
 * pasta importa os .txt de uma vez (webkitdirectory). Sem handle, sem
 * releitura automática — a tela diz isso.
 *
 * As regras são as mesmas da varredura, com os mesmos motivos: oculto
 * em qualquer parte do caminho (um item pela pasta oculta, não um por
 * arquivo dentro dela), profundidade além do limite (um item pela
 * subpasta funda demais, que fica não-verificável), limite de
 * arquivos (o resto fica não-verificável), grande, vazio, ilegível.
 * Não-.txt comum continua fora sem contar.
 */
async function scanImportedFolder(
  fileList: FileList,
  onProgress?: (read: number) => void,
): Promise<FolderScan> {
  const files: FolderFile[] = [];
  const skippedItems: SkippedItem[] = [];
  const unverifiablePrefixes = new Set<string>();
  const reportedAncestors = new Set<string>();
  let read = 0;

  const skipAncestor = (path: string, reason: string): void => {
    if (reportedAncestors.has(path)) return;
    reportedAncestors.add(path);
    skippedItems.push({ path, reason });
  };

  for (const file of Array.from(fileList)) {
    // webkitRelativePath vem "Pasta/sub/musica.txt": a identidade é o
    // caminho dentro da pasta, sem o nome dela na frente.
    const relative = file.webkitRelativePath || file.name;
    const path = relative.split("/").slice(1).join("/") || file.name;
    const parts = path.split("/");
    const containingDepth = parts.length - 1;
    const hiddenIndex = parts.findIndex((part) => part.startsWith("."));

    // Funda demais: a subpasta além do limite é o item e o prefixo
    // não-verificável, como na varredura. Oculto dentro dela nem é
    // enxergado; oculto antes do limite é o que a varredura veria.
    if (
      containingDepth > MAX_FOLDER_DEPTH &&
      (hiddenIndex === -1 || hiddenIndex > MAX_FOLDER_DEPTH)
    ) {
      const deepAncestor = parts.slice(0, MAX_FOLDER_DEPTH + 1).join("/");
      skipAncestor(deepAncestor, FOLDER_SKIPPED_REASONS.tooDeep);
      unverifiablePrefixes.add(deepAncestor);
      continue;
    }
    if (hiddenIndex >= 0) {
      skipAncestor(
        parts.slice(0, hiddenIndex + 1).join("/"),
        FOLDER_SKIPPED_REASONS.hidden,
      );
      continue;
    }
    if (!/\.txt$/i.test(file.name)) continue;
    if (files.length >= MAX_FOLDER_FILES) {
      skippedItems.push({ path, reason: FOLDER_SKIPPED_REASONS.fileLimit });
      unverifiablePrefixes.add("");
      continue;
    }
    if (file.size > MAX_FOLDER_FILE_BYTES) {
      skippedItems.push({ path, reason: FOLDER_SKIPPED_REASONS.tooLarge });
      continue;
    }

    const lastModified =
      typeof file.lastModified === "number" ? file.lastModified : undefined;
    const cached = readCache.get(path);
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
        skippedItems.push({
          path,
          reason: `${FOLDER_SKIPPED_REASONS.unreadable} (${describeFolderError(error)})`,
        });
        continue;
      }
      if (lastModified !== undefined) {
        readCache.set(path, { size: file.size, lastModified, text });
      }
    }

    if (!text.trim()) {
      skippedItems.push({ path, reason: FOLDER_SKIPPED_REASONS.empty });
      continue;
    }
    files.push({ path, text, size: file.size, lastModified });
    read += 1;
    try {
      onProgress?.(read);
    } catch {
      // Progresso é observador: se ele quebra, a leitura não quebra.
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  const prefixes = [...unverifiablePrefixes];
  return {
    files,
    skippedItems,
    skipped: skippedItems.length,
    unverifiablePrefixes: prefixes,
    complete: folderScanComplete(skippedItems, prefixes),
  };
}

/*
 * O handle persiste em IndexedDB (único lugar que guarda handle;
 * localStorage só guarda texto). Código próprio e pequeno, sem
 * dependência nova. No desktop, persistir vira guardar o caminho.
 *
 * Falha aqui sobe como erro, nunca é engolida: vínculo que não
 * guardou, não restaurou ou não esqueceu não pode parecer que sim.
 * Abertura bloqueada por outra aba e operação que não responde
 * viram erro claro com teto de tempo, em vez de promessa pendurada.
 */

const DB_NAME = "playright";
const STORE_NAME = "handles";
const HANDLE_KEY = "linked-folder";
const IDB_TIMEOUT_MS = 5000;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new Error(
        "este navegador não guarda o vínculo da pasta (IndexedDB indisponível)",
      ),
    );
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new Error(
          "o vínculo da pasta demorou demais para responder (IndexedDB sem resposta em 5 segundos)",
        ),
      );
    }, IDB_TIMEOUT_MS);
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        error ??
          new Error(
            "não consegui abrir o vínculo guardado da pasta (IndexedDB)",
          ),
      );
    };

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch (error) {
      fail(error);
      return;
    }
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onblocked = () => {
      fail(
        new Error(
          "o vínculo da pasta está bloqueado por outra aba aberta do PlayRight (IndexedDB bloqueado); feche a outra aba e tente de novo",
        ),
      );
    };
    request.onsuccess = () => {
      if (settled) {
        // Chegou depois do teto de tempo: fecha e não vaza conexão.
        request.result.close();
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => fail(request.error);
  });
}

async function idb<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      let result: T | undefined;
      let settled = false;
      const transaction = db.transaction(STORE_NAME, mode);
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          transaction.abort();
        } catch {
          // Já encerrada; o erro de tempo é o que importa.
        }
        reject(
          new Error(
            "o vínculo da pasta demorou demais para responder (IndexedDB sem resposta em 5 segundos)",
          ),
        );
      }, IDB_TIMEOUT_MS);
      const fail = (error: unknown): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(
          error ??
            new Error(
              "não consegui mexer no vínculo guardado da pasta (IndexedDB)",
            ),
        );
      };

      let request: IDBRequest<T>;
      try {
        request = run(transaction.objectStore(STORE_NAME));
      } catch (error) {
        fail(error);
        return;
      }
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => fail(request.error);
      // Só resolve quando a transação confirma: pedido aceito não é
      // vínculo guardado.
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result as T);
      };
      transaction.onerror = () => fail(transaction.error);
      transaction.onabort = () =>
        fail(
          transaction.error ??
            new Error(
              "a operação no vínculo guardado da pasta foi interrompida (IndexedDB)",
            ),
        );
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
  read: (handle, onProgress) =>
    readFolder(handle as FolderDirectoryHandle, onProgress),
  persist: async (handle) => {
    await idb("readwrite", (store) => store.put(handle, HANDLE_KEY));
  },
  restore: async () => {
    const handle = await idb<unknown>("readonly", (store) =>
      store.get(HANDLE_KEY),
    );
    if (handle === undefined || handle === null) return null;
    const candidate = handle as Partial<FolderDirectoryHandle>;
    if (
      typeof candidate.name !== "string" ||
      typeof candidate.values !== "function"
    ) {
      throw new Error(
        "o vínculo guardado da pasta está inválido; escolha a pasta de novo",
      );
    }
    return handle as FolderHandle;
  },
  forget: async () => {
    await idb("readwrite", (store) => store.delete(HANDLE_KEY));
  },
  importOnce: scanImportedFolder,
};
