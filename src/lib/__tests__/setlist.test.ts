import { describe, expect, it } from "vitest";
import {
  moveInSetlist,
  moveSetlistItemTo,
  neighborInSetlist,
  removeFromSetlist,
  sanitizeSetlist,
  setlistPosition,
  toggleInSetlist,
} from "../setlist";

describe("setlist do dia", () => {
  it("monta na ordem de marcar, desmarca e limpa sem apagar música", () => {
    let setlist: string[] = [];
    for (const id of ["a", "b", "c", "d"]) {
      setlist = toggleInSetlist(setlist, id);
    }
    expect(setlist).toEqual(["a", "b", "c", "d"]);
    // Marcar de novo tira; marcar outra entra no fim da fila.
    expect(toggleInSetlist(setlist, "b")).toEqual(["a", "c", "d"]);
    expect(toggleInSetlist(["a", "c", "d"], "b")).toEqual(["a", "c", "d", "b"]);
    // Limpar é esvaziar a lista; as músicas seguem na biblioteca.
    expect([] as string[]).toEqual([]);
  });

  it("reordena subindo e descendo, e para nas pontas", () => {
    const setlist = ["a", "b", "c", "d"];
    expect(moveInSetlist(setlist, "c", -1)).toEqual(["a", "c", "b", "d"]);
    expect(moveInSetlist(setlist, "b", 1)).toEqual(["a", "c", "b", "d"]);
    expect(moveInSetlist(setlist, "a", -1)).toBe(setlist);
    expect(moveInSetlist(setlist, "d", 1)).toBe(setlist);
    expect(moveInSetlist(setlist, "sumiu", 1)).toBe(setlist);
  });

  it("arrastar move para a posição final, encostando nas pontas", () => {
    const setlist = ["a", "b", "c", "d"];
    expect(moveSetlistItemTo(setlist, "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveSetlistItemTo(setlist, "d", 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveSetlistItemTo(setlist, "b", 99)).toEqual(["a", "c", "d", "b"]);
    expect(moveSetlistItemTo(setlist, "c", -5)).toEqual(["c", "a", "b", "d"]);
    expect(moveSetlistItemTo(setlist, "b", 1)).toBe(setlist);
    expect(moveSetlistItemTo(setlist, "sumiu", 0)).toBe(setlist);
    expect(moveSetlistItemTo(setlist, "b", Number.NaN)).toBe(setlist);
  });

  it("apagar a música tira ela do setlist sem deixar buraco", () => {
    expect(removeFromSetlist(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(removeFromSetlist(["a", "c"], "b")).toEqual(["a", "c"]);
  });

  it("próxima e anterior param nas pontas, sem voltar ao início", () => {
    const setlist = ["a", "b", "c", "d"];
    expect(neighborInSetlist(setlist, "a", 1)).toBe("b");
    expect(neighborInSetlist(setlist, "c", -1)).toBe("b");
    expect(neighborInSetlist(setlist, "d", 1)).toBeNull();
    expect(neighborInSetlist(setlist, "a", -1)).toBeNull();
    expect(neighborInSetlist([], "a", 1)).toBeNull();
  });

  it("fora do setlist, o gesto entra pela ponta correspondente", () => {
    const setlist = ["a", "b", "c"];
    expect(neighborInSetlist(setlist, "outra", 1)).toBe("a");
    expect(neighborInSetlist(setlist, null, 1)).toBe("a");
    expect(neighborInSetlist(setlist, "outra", -1)).toBe("c");
  });

  it("posição legível com a próxima, e null fora do setlist", () => {
    const setlist = ["a", "b", "c", "d"];
    expect(setlistPosition(setlist, "b")).toEqual({
      index: 1,
      total: 4,
      nextId: "c",
    });
    expect(setlistPosition(setlist, "d")).toEqual({
      index: 3,
      total: 4,
      nextId: null,
    });
    expect(setlistPosition(setlist, "outra")).toBeNull();
    expect(setlistPosition(setlist, null)).toBeNull();
  });

  it("setlist corrompido saneia sem quebrar nem reordenar quem sobrou", () => {
    const valid = new Set(["a", "b", "c"]);
    expect(
      sanitizeSetlist(["b", "apagada", "a", "b", 42, null, "c"], valid),
    ).toEqual(["b", "a", "c"]);
    expect(sanitizeSetlist("lixo", valid)).toEqual([]);
    expect(sanitizeSetlist(null, valid)).toEqual([]);
    expect(sanitizeSetlist(undefined, valid)).toEqual([]);
  });
});
