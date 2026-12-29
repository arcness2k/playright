import { describe, expect, it } from "vitest";
import {
  describeFolderError,
  scanFolderTree,
  type FolderDirectoryEntry,
  type FolderEntry,
  type FolderFileEntry,
} from "../folderScan";

function txtFile(name: string, text: string): FolderFileEntry {
  const bytes = new TextEncoder().encode(text);
  return {
    kind: "file",
    name,
    getFile: async () => ({
      size: bytes.byteLength,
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
  it("subpasta ilegível não derruba os .txt irmãos: entra o resto, conta a ignorada", async () => {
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
    // Travada + estranha contam; .jpg nem é cifra, não conta.
    expect(scan.skipped).toBe(2);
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

  it("valor que não é erro não quebra a descrição", () => {
    expect(describeFolderError("boom")).toBe("erro ao ler (Erro desconhecido)");
  });
});
