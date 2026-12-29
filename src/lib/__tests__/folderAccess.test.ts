import { describe, expect, it, vi } from "vitest";
import { FOLDER_SKIPPED_REASONS } from "../folder";
import { browserFolderSource, classifyPickError } from "../folderAccess";
import { MAX_FOLDER_DEPTH, MAX_FOLDER_FILES } from "../folderScan";

function domError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

/** File de mentira com o que a importação única lê dele. */
function importedFile(
  relativePath: string,
  text: string,
  options: { lastModified?: number; size?: number } = {},
): File {
  const bytes = new TextEncoder().encode(text);
  return {
    name: relativePath.split("/").pop() ?? relativePath,
    webkitRelativePath: relativePath,
    size: options.size ?? bytes.byteLength,
    lastModified: options.lastModified ?? 1000,
    arrayBuffer: async () => bytes.buffer as ArrayBuffer,
  } as unknown as File;
}

function fileList(files: File[]): FileList {
  return files as unknown as FileList;
}

describe("classifyPickError", () => {
  it("AbortError é cancelamento, não erro", () => {
    expect(
      classifyPickError(domError("AbortError", "The user aborted a request")),
    ).toEqual({ status: "cancelled" });
    // DOMException nem sempre é instanceof Error.
    expect(classifyPickError({ name: "AbortError" })).toEqual({
      status: "cancelled",
    });
  });

  it("outro erro vira erro com motivo claro", () => {
    expect(
      classifyPickError(domError("NotAllowedError", "Permission denied")),
    ).toEqual({
      status: "error",
      reason: "o navegador não deu permissão de leitura (NotAllowedError)",
    });
    expect(classifyPickError("boom")).toEqual({
      status: "error",
      reason: "erro ao ler (Erro desconhecido)",
    });
  });
});

describe("importOnce", () => {
  it("oculto em qualquer parte do caminho, um item por pasta oculta", async () => {
    const scan = await browserFolderSource.importOnce(
      fileList([
        importedFile("Cifras/.oculta/a.txt", "Artista - A\n\nG\n"),
        importedFile("Cifras/.oculta/b.txt", "Artista - B\n\nC\n"),
        importedFile("Cifras/.rascunho.txt", "Artista - R\n\nG\n"),
        importedFile("Cifras/.DS_Store", "lixo"),
        importedFile("Cifras/capa.jpg", "não é cifra"),
        importedFile("Cifras/boa-oculto.txt", "Artista - Boa\n\nG\n"),
      ]),
    );
    expect(scan.files.map((file) => file.path)).toEqual(["boa-oculto.txt"]);
    expect(scan.skippedItems).toEqual([
      { path: ".oculta", reason: FOLDER_SKIPPED_REASONS.hidden },
      { path: ".rascunho.txt", reason: FOLDER_SKIPPED_REASONS.hidden },
      { path: ".DS_Store", reason: FOLDER_SKIPPED_REASONS.hidden },
    ]);
    expect(scan.skipped).toBe(3);
    expect(scan.unverifiablePrefixes).toEqual([]);
    expect(scan.complete).toBe(true);
  });

  it("profundidade além do limite: um item e prefixo não-verificável", async () => {
    const deep = Array.from(
      { length: MAX_FOLDER_DEPTH + 1 },
      (_, index) => `nivel-${index + 1}`,
    ).join("/");
    const scan = await browserFolderSource.importOnce(
      fileList([
        importedFile(`Cifras/${deep}/funda.txt`, "Artista - F\n\nG\n"),
        importedFile(`Cifras/${deep}/outra.txt`, "Artista - O\n\nG\n"),
        importedFile("Cifras/boa-profunda.txt", "Artista - Boa\n\nG\n"),
      ]),
    );
    expect(scan.files.map((file) => file.path)).toEqual(["boa-profunda.txt"]);
    expect(scan.skippedItems).toEqual([
      { path: deep, reason: FOLDER_SKIPPED_REASONS.tooDeep },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([deep]);
    expect(scan.complete).toBe(false);
  });

  it("grande, vazio e ilegível com os mesmos motivos da varredura", async () => {
    const locked = importedFile("Cifras/travada-import.txt", "x");
    (locked as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer =
      async () => {
        throw domError("NotReadableError", "locked");
      };
    const scan = await browserFolderSource.importOnce(
      fileList([
        importedFile("Cifras/enorme-import.txt", "x", { size: 3_000_000 }),
        importedFile("Cifras/vazia-import.txt", " \n"),
        locked,
        importedFile("Cifras/boa-motivos.txt", "Artista - Boa\n\nG\n"),
      ]),
    );
    expect(scan.files.map((file) => file.path)).toEqual(["boa-motivos.txt"]);
    expect(scan.skippedItems).toEqual([
      { path: "enorme-import.txt", reason: FOLDER_SKIPPED_REASONS.tooLarge },
      { path: "vazia-import.txt", reason: FOLDER_SKIPPED_REASONS.empty },
      {
        path: "travada-import.txt",
        reason: expect.stringContaining(FOLDER_SKIPPED_REASONS.unreadable),
      },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([]);
    expect(scan.complete).toBe(false);
  });

  it("limite de arquivos deixa o resto não-verificável (prefixo vazio)", async () => {
    const files = Array.from({ length: MAX_FOLDER_FILES + 1 }, (_, i) =>
      importedFile(
        `Cifras/limite-${String(i).padStart(4, "0")}.txt`,
        "Artista - X\n\nG\n",
      ),
    );
    const scan = await browserFolderSource.importOnce(fileList(files));
    expect(scan.files).toHaveLength(MAX_FOLDER_FILES);
    expect(scan.skippedItems).toEqual([
      {
        path: `limite-${String(MAX_FOLDER_FILES).padStart(4, "0")}.txt`,
        reason: FOLDER_SKIPPED_REASONS.fileLimit,
      },
    ]);
    expect(scan.unverifiablePrefixes).toEqual([""]);
    expect(scan.complete).toBe(false);
  });

  it("progresso a cada arquivo lido e metadados no arquivo", async () => {
    const onProgress = vi.fn();
    const text = "Artista - A\n\nG\n  Letra\n";
    const scan = await browserFolderSource.importOnce(
      fileList([
        importedFile("Cifras/progresso-a.txt", text, { lastModified: 777 }),
        importedFile("Cifras/progresso-b.txt", "Artista - B\n\nC\n"),
      ]),
      onProgress,
    );
    expect(onProgress.mock.calls).toEqual([[1], [2]]);
    expect(scan.files[0]).toMatchObject({
      path: "progresso-a.txt",
      text,
      size: new TextEncoder().encode(text).byteLength,
      lastModified: 777,
    });
  });

  it("cache do adaptador evita reler na segunda importação", async () => {
    const text = "Artista - Cache\n\nG\n  Letra\n";
    const bytes = new TextEncoder().encode(text);
    const arrayBuffer = vi.fn(async () => bytes.buffer as ArrayBuffer);
    const makeFile = (): File =>
      ({
        name: "cache-import.txt",
        webkitRelativePath: "Cifras/cache-import.txt",
        size: bytes.byteLength,
        lastModified: 31337,
        arrayBuffer,
      }) as unknown as File;

    const first = await browserFolderSource.importOnce(fileList([makeFile()]));
    expect(first.files[0].text).toBe(text);
    expect(arrayBuffer).toHaveBeenCalledTimes(1);

    const second = await browserFolderSource.importOnce(fileList([makeFile()]));
    expect(second.files[0].text).toBe(text);
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
  });
});
