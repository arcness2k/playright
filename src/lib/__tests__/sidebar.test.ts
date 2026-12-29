import { describe, expect, it } from "vitest";
import { sanitizeSidebarCollapsed } from "../sidebar";
import { setlistRailItems } from "../setlist";

describe("lateral recolhível", () => {
  it("só true recolhe; lixo ou ausência abre expandida", () => {
    expect(sanitizeSidebarCollapsed(true)).toBe(true);
    expect(sanitizeSidebarCollapsed(false)).toBe(false);
    expect(sanitizeSidebarCollapsed("true")).toBe(false);
    expect(sanitizeSidebarCollapsed(1)).toBe(false);
    expect(sanitizeSidebarCollapsed({ collapsed: true })).toBe(false);
    expect(sanitizeSidebarCollapsed(null)).toBe(false);
    expect(sanitizeSidebarCollapsed(undefined)).toBe(false);
  });

  it("trilho mostra 1, 2, 3, 4 na sequência, atual destacado", () => {
    const songs = [
      { id: "a", title: "Primeira" },
      { id: "b", title: "Segunda" },
      { id: "c", title: "Terceira" },
      { id: "d", title: "Quarta" },
      { id: "fora", title: "Fora do setlist" },
    ];
    expect(setlistRailItems(["a", "b", "c", "d"], songs, "c")).toEqual([
      { id: "a", position: 1, title: "Primeira", active: false },
      { id: "b", position: 2, title: "Segunda", active: false },
      { id: "c", position: 3, title: "Terceira", active: true },
      { id: "d", position: 4, title: "Quarta", active: false },
    ]);
  });

  it("sem setlist, nenhum número inventado", () => {
    expect(setlistRailItems([], [{ id: "a", title: "Primeira" }], "a")).toEqual(
      [],
    );
  });

  it("música fora do setlist não destaca número nenhum", () => {
    const items = setlistRailItems(
      ["a", "b"],
      [
        { id: "a", title: "Primeira" },
        { id: "b", title: "Segunda" },
      ],
      "outra",
    );
    expect(items.every((item) => !item.active)).toBe(true);
  });
});
