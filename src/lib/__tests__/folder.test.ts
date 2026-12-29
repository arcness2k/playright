import { describe, expect, it } from "vitest";
import {
  decodeSongText,
  FOLDER_SKIPPED_REASONS,
  reconcileFolder,
  unlinkFolderSongs,
  type FolderFile,
  type FolderScan,
} from "../folder";
import { newSong, type Song } from "../songs";

function manualSong(text: string, title = "Manual"): Song {
  const song = newSong(text, title);
  song.tone = 2;
  song.capo = 3;
  song.display = { fontSize: 20, lineSpacing: 1.5, autoFit: false };
  return song;
}

function folderSong(path: string, text: string): Song {
  const song = manualSong(text);
  song.folderPath = path;
  return song;
}

/** Leitura completa e sem ignorados, salvo o que o teste disser. */
function scan(
  files: FolderFile[],
  extra: Partial<FolderScan> = {},
): FolderScan {
  const skippedItems = extra.skippedItems ?? [];
  return {
    files,
    skippedItems,
    skipped: skippedItems.length,
    unverifiablePrefixes: [],
    complete: true,
    ...extra,
  };
}

const TEXT_A = "Artista - Música A\nTom: G\n\nG\n  Letra A\n";
const TEXT_B = "Artista - Música B\nTom: C\n\nC\n  Letra B\n";

describe("reconcileFolder", () => {
  it("arquivo novo entra, inclusive de subpasta, com título do texto", () => {
    const result = reconcileFolder(
      [],
      scan([
        { path: "musica-a.txt", text: TEXT_A },
        { path: "repertorio/musica-b.txt", text: TEXT_B },
      ]),
    );
    expect(result.songs).toHaveLength(2);
    // Ordem determinística pelo caminho, arquivo solto e subpasta juntos.
    expect(result.songs.map((song) => song.title)).toEqual([
      "Música A",
      "Música B",
    ]);
    expect(result.songs[1].folderPath).toBe("repertorio/musica-b.txt");
    expect(result.summary.added).toBe(2);
    expect(result.message).toBe("Pasta lida: 2 novas.");
  });

  it("nome do arquivo é a reserva de título quando o texto não diz", () => {
    const result = reconcileFolder(
      [],
      scan([{ path: "so-acordes.txt", text: "G  D  Em\n" }]),
    );
    // Primeira linha vira título pelo parser atual; sem linha de
    // título aproveitável, quem nomeia é o arquivo.
    expect(result.songs[0].title).toBe("G  D  Em");
    const blank = reconcileFolder(
      [],
      scan([{ path: "nome-do-arquivo.txt", text: "\n\nG\n" }]),
    );
    expect(blank.songs[0].folderPath).toBe("nome-do-arquivo.txt");
  });

  it("arquivo editado atualiza no lugar preservando tom, capo, exibição e id", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const edited = TEXT_A.replace("Letra A", "Letra A corrigida");
    const result = reconcileFolder(
      [existing],
      scan([{ path: "musica-a.txt", text: edited }]),
    );
    expect(result.songs).toHaveLength(1);
    const song = result.songs[0];
    expect(song.id).toBe(existing.id);
    expect(song.text).toBe(edited);
    expect(song.tone).toBe(2);
    expect(song.capo).toBe(3);
    expect(song.display).toEqual(existing.display);
    expect(result.summary.updated).toBe(1);
    expect(result.message).toBe("Pasta lida: 1 atualizada.");
  });

  it("arquivo renomeado reaproveita a música pelo conteúdo idêntico", () => {
    const existing = folderSong("nome-antigo.txt", TEXT_A);
    const result = reconcileFolder(
      [existing],
      scan([{ path: "repertorio/nome-novo.txt", text: TEXT_A }]),
    );
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].id).toBe(existing.id);
    expect(result.songs[0].folderPath).toBe("repertorio/nome-novo.txt");
    expect(result.songs[0].tone).toBe(2);
    expect(result.summary).toMatchObject({ added: 0, linked: 1, missing: 0 });
  });

  it("música manual idêntica não duplica: passa a ser acompanhada", () => {
    const existing = manualSong(TEXT_A);
    const result = reconcileFolder(
      [existing],
      scan([{ path: "musica-a.txt", text: TEXT_A.replace(/\n/g, "\r\n") }]),
    );
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].id).toBe(existing.id);
    expect(result.songs[0].folderPath).toBe("musica-a.txt");
    expect(result.songs[0].display).toEqual(existing.display);
    expect(result.summary.linked).toBe(1);
  });

  it("dois arquivos idênticos na pasta continuam duas músicas", () => {
    const result = reconcileFolder(
      [],
      scan([
        { path: "a.txt", text: TEXT_A },
        { path: "b.txt", text: TEXT_A },
      ]),
    );
    expect(result.songs).toHaveLength(2);
    expect(result.summary.added).toBe(2);
  });

  it("várias gêmeas idênticas: cada arquivo reivindica uma, sem sobrar nem faltar", () => {
    const manuals = [
      manualSong(TEXT_A, "Manual 1"),
      manualSong(TEXT_A, "Manual 2"),
      manualSong(TEXT_A, "Manual 3"),
    ];
    const present = folderSong("presente.txt", TEXT_A);
    const result = reconcileFolder(
      [...manuals, present],
      scan([
        { path: "presente.txt", text: TEXT_A },
        { path: "copia-1.txt", text: TEXT_A },
        { path: "copia-2.txt", text: TEXT_A },
        { path: "copia-3.txt", text: TEXT_A },
        { path: "copia-4.txt", text: TEXT_A },
      ]),
    );
    // A que já estava na pasta não é gêmea de ninguém; as três
    // manuais vinculam uma a uma; a quarta cópia é música nova.
    expect(result.songs).toHaveLength(5);
    expect(result.summary).toMatchObject({ added: 1, linked: 3, missing: 0 });
    const byPath = new Map(
      result.songs.map((song) => [song.folderPath, song.id]),
    );
    expect(byPath.get("presente.txt")).toBe(present.id);
    expect(
      new Set([
        byPath.get("copia-1.txt"),
        byPath.get("copia-2.txt"),
        byPath.get("copia-3.txt"),
      ]),
    ).toEqual(new Set(manuals.map((song) => song.id)));
    expect(manuals.map((song) => song.id)).not.toContain(
      byPath.get("copia-4.txt"),
    );
  });

  it("arquivo apagado não apaga a música: fica fora da pasta, avisando uma vez", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const first = reconcileFolder([existing], scan([]));
    expect(first.songs).toHaveLength(1);
    expect(first.songs[0].folderMissing).toBe(true);
    expect(first.summary.missing).toBe(1);
    expect(first.message).toBe("Pasta lida: 1 fora da pasta.");

    const second = reconcileFolder(first.songs, scan([]));
    expect(second.songs).toBe(first.songs);
    expect(second.message).toBeNull();

    // Arquivo voltou: a marca sai sem virar notícia.
    const back = reconcileFolder(
      first.songs,
      scan([{ path: "musica-a.txt", text: TEXT_A }]),
    );
    expect(back.songs[0].folderMissing).toBe(false);
    expect(back.message).toBeNull();
  });

  it("subpasta sem acesso não marca fora da pasta quem mora dentro dela", () => {
    const inside = folderSong("repertorio/musica-a.txt", TEXT_A);
    const outside = folderSong("musica-b.txt", TEXT_B);
    const songs = [inside, outside];
    const result = reconcileFolder(
      songs,
      scan([], {
        skippedItems: [
          {
            path: "repertorio",
            reason: FOLDER_SKIPPED_REASONS.unreadableFolder,
          },
        ],
        unverifiablePrefixes: ["repertorio"],
        complete: false,
      }),
    );
    // Dentro da subpasta ilegível: não deu para saber, sem marca.
    // Fora dela, ausente de verdade: marca e conta.
    expect(result.songs[0].folderMissing).toBe(false);
    expect(result.songs[1].folderMissing).toBe(true);
    expect(result.summary.missing).toBe(1);
  });

  it("prefixo não-verificável não cobre caminho vizinho de nome parecido", () => {
    const neighbor = folderSong("repertorio-antigo/musica-a.txt", TEXT_A);
    const result = reconcileFolder(
      [neighbor],
      scan([], {
        unverifiablePrefixes: ["repertorio"],
        complete: false,
      }),
    );
    expect(result.songs[0].folderMissing).toBe(true);
    expect(result.summary.missing).toBe(1);
  });

  it("limite de arquivos (prefixo vazio) não marca ninguém como fora", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const songs = [existing];
    const result = reconcileFolder(
      songs,
      scan([], { unverifiablePrefixes: [""], complete: false }),
    );
    expect(result.songs).toBe(songs);
    expect(result.songs[0].folderMissing).toBe(false);
    expect(result.summary.missing).toBe(0);
    expect(result.message).toBeNull();
  });

  it("arquivo grande demais existe: não marca fora da pasta", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const songs = [existing];
    const result = reconcileFolder(
      songs,
      scan([], {
        skippedItems: [
          { path: "musica-a.txt", reason: FOLDER_SKIPPED_REASONS.tooLarge },
        ],
        complete: false,
      }),
    );
    expect(result.songs).toBe(songs);
    expect(result.songs[0].folderMissing).toBe(false);
    expect(result.summary).toMatchObject({ missing: 0, skipped: 1 });
  });

  it("arquivo vazio ou ilegível também não prova ausência", () => {
    for (const reason of [
      FOLDER_SKIPPED_REASONS.empty,
      FOLDER_SKIPPED_REASONS.unreadable,
    ]) {
      const existing = folderSong("musica-a.txt", TEXT_A);
      const result = reconcileFolder(
        [existing],
        scan([], {
          skippedItems: [{ path: "musica-a.txt", reason }],
          complete: false,
        }),
      );
      expect(result.songs[0].folderMissing).toBe(false);
      expect(result.summary.missing).toBe(0);
    }
  });

  it("já fora da pasta e continua não-verificável: mantém a marca, sem contar de novo", () => {
    const existing = folderSong("repertorio/musica-a.txt", TEXT_A);
    existing.folderMissing = true;
    const songs = [existing];
    const result = reconcileFolder(
      songs,
      scan([], {
        unverifiablePrefixes: ["repertorio"],
        complete: false,
      }),
    );
    expect(result.songs).toBe(songs);
    expect(result.songs[0].folderMissing).toBe(true);
    expect(result.summary.missing).toBe(0);
    expect(result.message).toBeNull();
  });

  it("leitura antiga sem os campos novos reconcilia como antes", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const legacy = { files: [], skipped: 2 } as unknown as FolderScan;
    const result = reconcileFolder([existing], legacy);
    expect(result.songs[0].folderMissing).toBe(true);
    expect(result.summary).toMatchObject({ missing: 1, skipped: 2 });
  });

  it("ilegível é ignorado com contagem no resumo, sem travar o resto", () => {
    const result = reconcileFolder(
      [],
      scan([{ path: "musica-a.txt", text: TEXT_A }], {
        skippedItems: [
          { path: "travada.txt", reason: FOLDER_SKIPPED_REASONS.unreadable },
          { path: "vazia.txt", reason: FOLDER_SKIPPED_REASONS.empty },
        ],
        complete: false,
      }),
    );
    expect(result.songs).toHaveLength(1);
    expect(result.summary.skipped).toBe(2);
    expect(result.message).toBe("Pasta lida: 1 nova, 2 ignoradas.");
  });

  it("nada mudou: mesma lista, mesma referência, silêncio", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const songs = [existing];
    const result = reconcileFolder(
      songs,
      scan([{ path: "musica-a.txt", text: TEXT_A }]),
    );
    expect(result.songs).toBe(songs);
    expect(result.message).toBeNull();
  });

  it("caminho apagado da biblioteca de propósito não ressuscita", () => {
    const result = reconcileFolder(
      [],
      scan([{ path: "musica-a.txt", text: TEXT_A }]),
      { ignoredPaths: new Set(["musica-a.txt"]) },
    );
    expect(result.songs).toHaveLength(0);
    expect(result.message).toBeNull();
  });

  it("trocar de pasta revincula pelo conteúdo preservando configuração", () => {
    const existing = folderSong("pasta-antiga/musica-a.txt", TEXT_A);
    const result = reconcileFolder(
      [existing],
      scan([{ path: "musica-a.txt", text: TEXT_A }]),
      { resetSource: true },
    );
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].id).toBe(existing.id);
    expect(result.songs[0].folderPath).toBe("musica-a.txt");
    expect(result.songs[0].display).toEqual(existing.display);
  });

  it("desvincular mantém as músicas, só voltam a ser manuais", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    existing.folderMissing = true;
    const result = unlinkFolderSongs([existing]);
    expect(result).toHaveLength(1);
    expect(result[0].folderPath).toBeNull();
    expect(result[0].folderMissing).toBe(false);
    expect(result[0].text).toBe(TEXT_A);
  });
});

describe("decodeSongText", () => {
  it("UTF-8 continua UTF-8", () => {
    const bytes = new TextEncoder().encode("Música ção").buffer;
    expect(decodeSongText(bytes)).toBe("Música ção");
  });

  it("ANSI antigo (windows-1252) não vira caractere quebrado", () => {
    // "Música" em windows-1252: ú = 0xFA
    const bytes = new Uint8Array([0x4d, 0xfa, 0x73, 0x69, 0x63, 0x61]).buffer;
    expect(decodeSongText(bytes)).toBe("Música");
  });
});
