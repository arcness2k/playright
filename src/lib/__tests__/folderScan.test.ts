import { describe, expect, it, vi } from "vitest";
import { FOLDER_SKIPPED_REASONS } from "../folder";
import {
  describeFolderError,
  MAX_FOLDER_DEPTH,
  MAX_FOLDER_FILES,
  scanFolderTree,
  type FolderDirectoryEntry,
  type FolderEntry,
  type FolderFileEntry,
  type FolderReadCache,
} from "../folderScan";

function txtFile(
  name: string,
  text: string,
  lastModified = 1000,
): FolderFileEntry {
  const bytes = new TextEncoder().encode(text);
  return {
    kind: "file",
    name,
    getFile: async () => ({
      size: bytes.byteLength,
      lastModified,
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }),
  };
}

function directory(name: string, entries: FolderEntry[]): FolderDirectoryEntry {
  return {
    kind: "directory",
    name,
    values: async function* () {
      yield* entries;
    },
  };
}

/** Pasta que lança ao iterar: sem permissão, link quebrado, nuvem. */
function unreadableDirectory(name: string, error: Error): FolderDirectoryEntry {
  return {
    kind: "directory",
    name,
    values: () => ({
      [Symbol.asyncIterator]: () => ({
        next: async () => {
          throw error;
        },
      }),
    }),
  };
}

function domError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe("scanFolderTree", () => {
  it("subpasta ilegível não derruba os .txt irmãos e fica não-verificável", async () => {
    const root = directory("Cifras", [
      txtFile("musica-a.txt", "Artista - A\n\nG\n  Letra A\n"),
      unreadableDirectory(
        "sem-acesso",
        domError("NotAllowedError", "Permission denied"),
      ),
      txtFile("musica-b.txt", "Artista - B\n\nC\n  Letra B\n"),
    ]);
    const scan = await scanFolderTree(root);
    expect(scan.files.map((file) => file.path)).toEqual([
      "musica-a.txt",
      "musica-b.txt",
    ]);
    expect(scan.skipped).toBe(1);
    expect(scan.skippedItems).toEqual([
      {
        path: "sem-acesso",
        reason: expect.stringContaining(
          FOLDER_SKIPPED_REASONS.unreadableFolder,
        ),
      },
    ]);
    expect(scan.unverifiablePrefixes).toEqual(["sem-acesso"]);
    expect(scan.complete).toBe(false);
  });

  it("subpasta que falha no meio mantém o que já leu dela", async () => {
    const partial: FolderDirectoryEntry = {
      kind: "directory",
      name: "repertorio",
      values: async function* () {
        yield txtFile("dentro.txt", "Artista - Dentro\n\nG\n  Letra\n");
        throw domError(
          "NotReadableError",
          "The requested file could not be read",
        );
      },
    };
    const root = directory("Cifras", [
      partial,
      txtFile("fora.txt", "Artista - Fora\n\nC\n  Letra\n"),
    ]);
    const scan = await scanFolderTree(root);
    expect(scan.files.map((file) => file.path)).toEqual([
      "fora.txt",
      "repertorio/dentro.txt",
    ]);
    expect(scan.skipped).toBe(1);
    expect(scan.unverifiablePrefixes).toEqual(["repertorio"]);
    expect(scan.complete).toBe(false);
  });

  it("arquivo que lança ao abrir e entrada de tipo estranho são ignorados, sem travar", async () => {
    const locked: FolderFileEntry = {
      kind: "file",
      name: "travada.txt",
      getFile: async () => {
        throw domError("NotReadableError", "locked");
      },
    };
    const strange = {
      kind: "symlink",
      name: "atalho",
    } as unknown as FolderEntry;
    const root = directory("Cifras", [
      locked,
      strange,
      txtFile("boa.txt", "Artista - Boa\n\nG\n  Letra\n"),
      txtFile("capa.jpg", "não é cifra"),
    ]);
    const scan = await scanFolderTree(root);
    expect(scan.files.map((file) => file.path)).toEqual(["boa.txt"]);
    // Travada + estranha contam com motivo; .jpg nem é cifra, não conta.
    expect(scan.skipped).toBe(2);
    expect(scan.skippedItems).toEqual([
      {
        path: "travada.txt",
        reason: expect.stringContaining(FOLDER_SKIPPED_REASONS.unreadable),
      },
      { path: "atalho", reason: FOLDER_SKIPPED_REASONS.unknownKind },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([]);
    expect(scan.complete).toBe(false);
  });

  it("oculto, arquivo ou pasta, é ignorado com motivo e não tira a completude", async () => {
    const root = directory("Cifras", [
      txtFile(".rascunho.txt", "Artista - Rascunho\n\nG\n  Letra\n"),
      directory(".git", [txtFile("config.txt", "não é repertório\n")]),
      txtFile("boa.txt", "Artista - Boa\n\nG\n  Letra\n"),
    ]);
    const scan = await scanFolderTree(root);
    expect(scan.files.map((file) => file.path)).toEqual(["boa.txt"]);
    expect(scan.skippedItems).toEqual([
      { path: ".rascunho.txt", reason: FOLDER_SKIPPED_REASONS.hidden },
      { path: ".git", reason: FOLDER_SKIPPED_REASONS.hidden },
    ]);
    expect(scan.skipped).toBe(2);
    expect(scan.unverifiablePrefixes).toEqual([]);
    expect(scan.complete).toBe(true);
  });

  it("profundidade excedida vira item e prefixo não-verificável", async () => {
    // MAX_FOLDER_DEPTH subpastas entram; a próxima não é descida.
    let entry: FolderEntry = txtFile("funda.txt", "Artista - Funda\n\nG\n");
    for (let level = MAX_FOLDER_DEPTH + 1; level >= 1; level -= 1) {
      entry = directory(`nivel-${level}`, [entry]);
    }
    const root = directory("Cifras", [
      entry,
      txtFile("boa.txt", "Artista - Boa\n\nG\n  Letra\n"),
    ]);
    const scan = await scanFolderTree(root);
    expect(scan.files.map((file) => file.path)).toEqual(["boa.txt"]);
    const deepPath = Array.from(
      { length: MAX_FOLDER_DEPTH + 1 },
      (_, index) => `nivel-${index + 1}`,
    ).join("/");
    expect(scan.skippedItems).toEqual([
      { path: deepPath, reason: FOLDER_SKIPPED_REASONS.tooDeep },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([deepPath]);
    expect(scan.complete).toBe(false);
  });

  it("grande demais e vazio são ignorados com motivo, sem prefixo", async () => {
    const huge: FolderFileEntry = {
      kind: "file",
      name: "enorme.txt",
      getFile: async () => ({
        size: 3_000_000,
        lastModified: 1000,
        arrayBuffer: async () => {
          throw new Error("não devia abrir arquivo grande demais");
        },
      }),
    };
    const root = directory("Cifras", [
      huge,
      txtFile("vazia.txt", "  \n\n"),
      txtFile("boa.txt", "Artista - Boa\n\nG\n  Letra\n"),
    ]);
    const scan = await scanFolderTree(root);
    expect(scan.files.map((file) => file.path)).toEqual(["boa.txt"]);
    expect(scan.skippedItems).toEqual([
      { path: "enorme.txt", reason: FOLDER_SKIPPED_REASONS.tooLarge },
      { path: "vazia.txt", reason: FOLDER_SKIPPED_REASONS.empty },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([]);
    expect(scan.complete).toBe(false);
  });

  it("limite de arquivos deixa o resto não-verificável (prefixo vazio)", async () => {
    const entries = Array.from({ length: MAX_FOLDER_FILES + 1 }, (_, i) =>
      txtFile(`musica-${String(i).padStart(4, "0")}.txt`, "Artista - X\n\nG\n"),
    );
    const scan = await scanFolderTree(directory("Cifras", entries));
    expect(scan.files).toHaveLength(MAX_FOLDER_FILES);
    expect(scan.skippedItems).toEqual([
      {
        path: `musica-${String(MAX_FOLDER_FILES).padStart(4, "0")}.txt`,
        reason: FOLDER_SKIPPED_REASONS.fileLimit,
      },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([""]);
    expect(scan.complete).toBe(false);
  });

  it("progresso é chamado a cada arquivo lido, com a contagem", async () => {
    const onProgress = vi.fn();
    const root = directory("Cifras", [
      txtFile("a.txt", "Artista - A\n\nG\n"),
      txtFile("capa.jpg", "não é cifra"),
      txtFile("vazia.txt", ""),
      directory("sub", [txtFile("b.txt", "Artista - B\n\nC\n")]),
    ]);
    const scan = await scanFolderTree(root, { onProgress });
    expect(scan.files).toHaveLength(2);
    expect(onProgress.mock.calls).toEqual([[1], [2]]);
  });

  it("cache evita reler: segunda leitura não chama arrayBuffer", async () => {
    const cache: FolderReadCache = new Map();
    const text = "Artista - A\n\nG\n  Letra A\n";
    const bytes = new TextEncoder().encode(text);
    const arrayBuffer = vi.fn(async () => bytes.buffer as ArrayBuffer);
    const entry: FolderFileEntry = {
      kind: "file",
      name: "musica-a.txt",
      getFile: async () => ({
        size: bytes.byteLength,
        lastModified: 4242,
        arrayBuffer,
      }),
    };
    const root = directory("Cifras", [entry]);

    const first = await scanFolderTree(root, { cache });
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
    expect(first.files[0]).toMatchObject({
      path: "musica-a.txt",
      text,
      size: bytes.byteLength,
      lastModified: 4242,
    });

    const onProgress = vi.fn();
    const second = await scanFolderTree(root, { cache, onProgress });
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
    expect(second.files[0].text).toBe(text);
    // Do cache também é arquivo lido para o progresso.
    expect(onProgress.mock.calls).toEqual([[1]]);
  });

  it("cache não reaproveita quando tamanho ou modificação muda", async () => {
    const cache: FolderReadCache = new Map();
    const first = await scanFolderTree(
      directory("Cifras", [txtFile("a.txt", "Artista - A\n\nG\n", 1000)]),
      { cache },
    );
    expect(first.files[0].text).toContain("Artista - A");

    const edited = "Artista - A editada\n\nG\n";
    const second = await scanFolderTree(
      directory("Cifras", [txtFile("a.txt", edited, 2000)]),
      { cache },
    );
    expect(second.files[0].text).toBe(edited);
    expect(cache.get("a.txt")?.text).toBe(edited);
  });

  it("raiz ilegível continua erro total, com o erro original subindo", async () => {
    const root = unreadableDirectory(
      "Cifras",
      domError("NotAllowedError", "Permission denied"),
    );
    await expect(scanFolderTree(root)).rejects.toMatchObject({
      name: "NotAllowedError",
    });
  });
});

describe("describeFolderError", () => {
  it("permissão negada vira frase clara com o nome real do erro", () => {
    expect(
      describeFolderError(domError("NotAllowedError", "Permission denied")),
    ).toBe("o navegador não deu permissão de leitura (NotAllowedError)");
  });

  it("pasta sumida diz que pode ter sido movida ou apagada", () => {
    expect(
      describeFolderError(domError("NotFoundError", "not found")),
    ).toContain("movida ou apagada");
  });

  it("erro desconhecido carrega nome e mensagem, sem stack", () => {
    const reason = describeFolderError(
      domError("TypeError", "entry.values is not a function"),
    );
    expect(reason).toBe(
      "erro ao ler (TypeError: entry.values is not a function)",
    );
    expect(reason).not.toContain("\n");
  });

  it("DOMException sem ser Error ainda é descrita pelo nome", () => {
    expect(
      describeFolderError({ name: "NotAllowedError", message: "denied" }),
    ).toBe("o navegador não deu permissão de leitura (NotAllowedError)");
  });

  it("valor que não é erro não quebra a descrição", () => {
    expect(describeFolderError("boom")).toBe("erro ao ler (Erro desconhecido)");
  });
});
