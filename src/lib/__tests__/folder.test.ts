import { describe, expect, it } from "vitest";
import { decodeSongText, reconcileFolder, unlinkFolderSongs } from "../folder";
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

const TEXT_A = "Artista - Música A\nTom: G\n\nG\n  Letra A\n";
const TEXT_B = "Artista - Música B\nTom: C\n\nC\n  Letra B\n";

describe("reconcileFolder", () => {
  it("arquivo novo entra, inclusive de subpasta, com título do texto", () => {
    const result = reconcileFolder([], {
      files: [
        { path: "musica-a.txt", text: TEXT_A },
        { path: "repertorio/musica-b.txt", text: TEXT_B },
      ],
      skipped: 0,
    });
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
    const result = reconcileFolder([], {
      files: [{ path: "so-acordes.txt", text: "G  D  Em\n" }],
      skipped: 0,
    });
    // Primeira linha vira título pelo parser atual; sem linha de
    // título aproveitável, quem nomeia é o arquivo.
    expect(result.songs[0].title).toBe("G  D  Em");
    const blank = reconcileFolder([], {
      files: [{ path: "nome-do-arquivo.txt", text: "\n\nG\n" }],
      skipped: 0,
    });
    expect(blank.songs[0].folderPath).toBe("nome-do-arquivo.txt");
  });

  it("arquivo editado atualiza no lugar preservando tom, capo, exibição e id", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const edited = TEXT_A.replace("Letra A", "Letra A corrigida");
    const result = reconcileFolder([existing], {
      files: [{ path: "musica-a.txt", text: edited }],
      skipped: 0,
    });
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
    const result = reconcileFolder([existing], {
      files: [{ path: "repertorio/nome-novo.txt", text: TEXT_A }],
      skipped: 0,
    });
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].id).toBe(existing.id);
    expect(result.songs[0].folderPath).toBe("repertorio/nome-novo.txt");
    expect(result.songs[0].tone).toBe(2);
    expect(result.summary).toMatchObject({ added: 0, linked: 1, missing: 0 });
  });

  it("música manual idêntica não duplica: passa a ser acompanhada", () => {
    const existing = manualSong(TEXT_A);
    const result = reconcileFolder([existing], {
      files: [{ path: "musica-a.txt", text: TEXT_A.replace(/\n/g, "\r\n") }],
      skipped: 0,
    });
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].id).toBe(existing.id);
    expect(result.songs[0].folderPath).toBe("musica-a.txt");
    expect(result.songs[0].display).toEqual(existing.display);
    expect(result.summary.linked).toBe(1);
  });

  it("dois arquivos idênticos na pasta continuam duas músicas", () => {
    const result = reconcileFolder([], {
      files: [
        { path: "a.txt", text: TEXT_A },
        { path: "b.txt", text: TEXT_A },
      ],
      skipped: 0,
    });
    expect(result.songs).toHaveLength(2);
    expect(result.summary.added).toBe(2);
  });

  it("arquivo apagado não apaga a música: fica fora da pasta, avisando uma vez", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const first = reconcileFolder([existing], { files: [], skipped: 0 });
    expect(first.songs).toHaveLength(1);
    expect(first.songs[0].folderMissing).toBe(true);
    expect(first.summary.missing).toBe(1);
    expect(first.message).toBe("Pasta lida: 1 fora da pasta.");

    const second = reconcileFolder(first.songs, { files: [], skipped: 0 });
    expect(second.songs).toBe(first.songs);
    expect(second.message).toBeNull();

    // Arquivo voltou: a marca sai sem virar notícia.
    const back = reconcileFolder(first.songs, {
      files: [{ path: "musica-a.txt", text: TEXT_A }],
      skipped: 0,
    });
    expect(back.songs[0].folderMissing).toBe(false);
    expect(back.message).toBeNull();
  });

  it("ilegível é ignorado com contagem no resumo, sem travar o resto", () => {
    const result = reconcileFolder([], {
      files: [{ path: "musica-a.txt", text: TEXT_A }],
      skipped: 2,
    });
    expect(result.songs).toHaveLength(1);
    expect(result.summary.skipped).toBe(2);
    expect(result.message).toBe("Pasta lida: 1 nova, 2 ignoradas.");
  });

  it("nada mudou: mesma lista, mesma referência, silêncio", () => {
    const existing = folderSong("musica-a.txt", TEXT_A);
    const songs = [existing];
    const result = reconcileFolder(songs, {
      files: [{ path: "musica-a.txt", text: TEXT_A }],
      skipped: 0,
    });
    expect(result.songs).toBe(songs);
    expect(result.message).toBeNull();
  });

  it("caminho apagado da biblioteca de propósito não ressuscita", () => {
    const result = reconcileFolder(
      [],
      {
        files: [{ path: "musica-a.txt", text: TEXT_A }],
        skipped: 0,
      },
      { ignoredPaths: new Set(["musica-a.txt"]) },
    );
    expect(result.songs).toHaveLength(0);
    expect(result.message).toBeNull();
  });

  it("trocar de pasta revincula pelo conteúdo preservando configuração", () => {
    const existing = folderSong("pasta-antiga/musica-a.txt", TEXT_A);
    const result = reconcileFolder(
      [existing],
      {
        files: [{ path: "musica-a.txt", text: TEXT_A }],
        skipped: 0,
      },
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
