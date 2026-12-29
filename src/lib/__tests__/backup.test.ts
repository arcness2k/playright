import { describe, expect, it } from "vitest";
import {
  createBackup,
  mergeBackup,
  parseBackup,
  serializeBackup,
  type BackupState,
  type PlayRightBackup,
} from "../backup";
import { DEFAULT_DISPLAY, type Song } from "../songs";

function makeSong(patch: Partial<Song> = {}): Song {
  return {
    id: "1",
    title: "Canção da Estrada",
    artist: "Artista Inventado",
    text: "Artista Inventado - Canção da Estrada\n\nG\n  Letra",
    tone: 0,
    capo: 0,
    display: { ...DEFAULT_DISPLAY },
    folderPath: null,
    folderMissing: false,
    updatedAt: 100,
    ...patch,
  };
}

const manual = makeSong();
const daPasta = makeSong({
  id: "2",
  title: "Da Pasta",
  artist: "Outra Pessoa",
  text: "Outra Pessoa - Da Pasta\n\nC\n  Letra da pasta",
  folderPath: "repertorio/da-pasta.txt",
});

const state: BackupState = {
  songs: [manual, daPasta],
  setlist: ["2", "1"],
  theme: "claro",
  ignoredPaths: ["apagada.txt"],
  sidebarCollapsed: true,
  exportedAt: 123456,
};

describe("backup: ida e volta", () => {
  it("create -> serialize -> parse devolve o mesmo, sem descarte", () => {
    const backup = createBackup(state);
    expect(backup.app).toBe("playright");
    expect(backup.version).toBe(1);
    expect(backup.exportedAt).toBe(123456);

    const parsed = parseBackup(serializeBackup(state));
    expect(parsed).toEqual({ ok: true, backup, dropped: 0 });
  });

  it("create saneia o que sairia quebrado", () => {
    const backup = createBackup({
      ...state,
      setlist: ["1", "sumiu", "1"],
      ignoredPaths: new Set(["a.txt", "a.txt"]),
    });
    expect(backup.setlist).toEqual(["1"]);
    expect(backup.ignoredPaths).toEqual(["a.txt"]);
  });

  it("backup corrompido é recusado com motivo, sem importar metade", () => {
    const casos = [
      "{quebrado",
      JSON.stringify({ app: "outro", version: 1, songs: [] }),
      JSON.stringify({ app: "playright", version: 2, songs: [] }),
      JSON.stringify({ app: "playright", version: 1, songs: "todas" }),
      JSON.stringify({ app: "playright", version: 1, songs: [], setlist: 42 }),
      JSON.stringify(["playright"]),
      "null",
    ];
    for (const texto of casos) {
      const parsed = parseBackup(texto);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.reason.length).toBeGreaterThan(0);
    }
  });

  it("id duplicado: primeiro preserva, setlist fica com o primeiro", () => {
    const texto = JSON.stringify({
      app: "playright",
      version: 1,
      exportedAt: 1,
      songs: [manual, { ...manual, title: "Cópia" }],
      setlist: ["1"],
      theme: "escuro",
      ignoredPaths: [],
      sidebarCollapsed: false,
    });
    const parsed = parseBackup(texto);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.songs).toHaveLength(2);
    expect(parsed.backup.songs[0].id).toBe("1");
    expect(parsed.backup.songs[0].title).toBe(manual.title);
    expect(parsed.backup.songs[1].id).not.toBe("1");
    expect(parsed.backup.setlist).toEqual(["1"]);
    expect(parsed.dropped).toBeGreaterThanOrEqual(1);
  });

  it("tema inválido volta ao escuro contando descarte", () => {
    const parsed = parseBackup(
      JSON.stringify({
        app: "playright",
        version: 1,
        exportedAt: 1,
        songs: [manual],
        setlist: ["1", "sumiu"],
        theme: "neon",
        ignoredPaths: ["a.txt", "a.txt", 42],
        sidebarCollapsed: "sim",
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.theme).toBe("escuro");
    expect(parsed.backup.sidebarCollapsed).toBe(false);
    expect(parsed.backup.setlist).toEqual(["1"]);
    expect(parsed.backup.ignoredPaths).toEqual(["a.txt"]);
    // tema + setlist + 2 ignorados + lateral
    expect(parsed.dropped).toBe(5);
  });
});

describe("backup: merge e replace", () => {
  it("merge não duplica nem apaga; pasta é fonte, manual recebe do backup", () => {
    const soAtual = makeSong({
      id: "3",
      title: "Só Existe Aqui",
      text: "Só Existe Aqui\n\nD\n  Letra",
    });
    const backup: PlayRightBackup = createBackup({
      songs: [
        // Manual nos dois, mesmo id: conteúdo e preparações do backup.
        makeSong({
          title: "Canção da Estrada (revisada)",
          text: "Artista Inventado - Canção da Estrada\n\nG\n  Letra revisada",
          tone: 2,
          capo: 1,
          updatedAt: 200,
        }),
        // Da pasta aqui, id diferente lá: casa pelo caminho, texto
        // atual fica, preparações vêm do backup.
        makeSong({
          id: "outro-id",
          title: "Título Velho do Backup",
          text: "Texto velho que a pasta já superou",
          tone: -1,
          folderPath: "repertorio/da-pasta.txt",
          updatedAt: 200,
        }),
        // Nova: entra como nova.
        makeSong({
          id: "4",
          title: "Nova do Backup",
          text: "Nova do Backup\n\nA\n  Letra",
        }),
      ],
      setlist: ["4", "1"],
      theme: "escuro",
      ignoredPaths: ["nova-ignorada.txt", "apagada.txt"],
      sidebarCollapsed: false,
      exportedAt: 200,
    });

    const result = mergeBackup(
      {
        songs: [manual, daPasta, soAtual],
        setlist: ["3"],
        ignoredPaths: ["apagada.txt"],
      },
      backup,
      "merge",
    );

    expect(result.added).toBe(1);
    expect(result.updated).toBe(2);
    expect(result.songs.map((song) => song.id)).toEqual(["1", "2", "3", "4"]);
    const [revisada, pasta, intacta] = result.songs;
    expect(revisada.title).toContain("revisada");
    expect(revisada.text).toContain("Letra revisada");
    expect(revisada.tone).toBe(2);
    expect(revisada.capo).toBe(1);
    expect(pasta.title).toBe("Da Pasta");
    expect(pasta.text).toBe(daPasta.text);
    expect(pasta.tone).toBe(-1);
    expect(intacta).toEqual(soAtual);
    // Setlist: atual primeiro, novos do backup na ordem dele.
    expect(result.setlist).toEqual(["3", "4", "1"]);
    expect(result.ignoredPaths).toEqual(["apagada.txt", "nova-ignorada.txt"]);
  });

  it("casa por texto normalizado e remapeia o setlist para o id atual", () => {
    const backup = createBackup({
      songs: [
        makeSong({
          id: "id-de-outra-maquina",
          title: "Mesma Cifra, Outro Título",
          text: `\r\n${manual.text.replace(/\n/g, "\r\n")}\n`,
          tone: 3,
          updatedAt: 200,
        }),
      ],
      setlist: ["id-de-outra-maquina"],
      theme: "escuro",
      ignoredPaths: [],
      sidebarCollapsed: false,
      exportedAt: 200,
    });
    const result = mergeBackup(
      { songs: [manual], setlist: [], ignoredPaths: [] },
      backup,
      "merge",
    );
    expect(result.added).toBe(0);
    expect(result.updated).toBe(1);
    expect(result.songs).toHaveLength(1);
    expect(result.songs[0].id).toBe("1");
    expect(result.songs[0].title).toBe("Mesma Cifra, Outro Título");
    expect(result.songs[0].tone).toBe(3);
    expect(result.setlist).toEqual(["1"]);
  });

  it("importar o mesmo backup de novo não duplica nem conta atualização", () => {
    const backup = createBackup(state);
    const primeira = mergeBackup(
      { songs: [], setlist: [], ignoredPaths: [] },
      backup,
      "merge",
    );
    expect(primeira.added).toBe(2);
    const segunda = mergeBackup(
      {
        songs: primeira.songs,
        setlist: primeira.setlist,
        ignoredPaths: primeira.ignoredPaths,
      },
      backup,
      "merge",
    );
    expect(segunda.added).toBe(0);
    expect(segunda.updated).toBe(0);
    expect(segunda.songs).toEqual(primeira.songs);
    expect(segunda.setlist).toEqual(primeira.setlist);
  });

  it("replace é exatamente o backup saneado, sem sobra do atual", () => {
    const backup = createBackup(state);
    const result = mergeBackup(
      {
        songs: [makeSong({ id: "extra", title: "Extra" })],
        setlist: ["extra"],
        ignoredPaths: ["extra.txt"],
      },
      backup,
      "replace",
    );
    expect(result.songs).toEqual(backup.songs);
    expect(result.setlist).toEqual(backup.setlist);
    expect(result.ignoredPaths).toEqual(backup.ignoredPaths);
    expect(result.added).toBe(backup.songs.length);
    expect(result.updated).toBe(0);
  });
});
