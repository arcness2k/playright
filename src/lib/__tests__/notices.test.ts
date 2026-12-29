import { describe, expect, it } from "vitest";
import {
  dismissNotice,
  enqueueNotice,
  expireNotices,
  nextNoticeExpiry,
  visibleNotices,
  type NoticeItem,
} from "../notices";

const transient = (
  id: number,
  text: string,
  expiresAt: number,
): NoticeItem => ({
  id,
  text,
  kind: "transient",
  expiresAt,
});
const action = (id: number, text: string): NoticeItem => ({
  id,
  text,
  kind: "action",
  expiresAt: null,
});

describe("fila de avisos", () => {
  it("transitório expira sozinho; quem pede ação fica", () => {
    const queue = [
      transient(1, "Última tela desta música.", 4_000),
      action(2, "Desfazer?"),
    ];
    expect(expireNotices(queue, 3_999)).toHaveLength(2);
    expect(expireNotices(queue, 4_000).map((n) => n.id)).toEqual([2]);
    expect(expireNotices(queue, 999_999).map((n) => n.id)).toEqual([2]);
  });

  it("repetir o mesmo aviso renova o tempo em vez de empilhar cópia", () => {
    const queue = [transient(1, "Última tela desta música.", 4_000)];
    const again = enqueueNotice(
      queue,
      transient(2, "Última tela desta música.", 9_000),
      5_000,
      4_000,
    );
    expect(again).toHaveLength(1);
    expect(again[0].id).toBe(1);
    expect(again[0].expiresAt).toBe(9_000);
  });

  it("aviso de ação repetido não duplica nem ganha expiração", () => {
    const queue = [action(1, "Não consegui guardar.")];
    const again = enqueueNotice(queue, action(2, "Não consegui guardar."), 0);
    expect(again).toHaveLength(1);
    expect(again[0].expiresAt).toBeNull();
  });

  it("dispensar tira só o aviso certo", () => {
    const queue = [transient(1, "a", 1), action(2, "b"), transient(3, "c", 1)];
    expect(dismissNotice(queue, 2).map((n) => n.id)).toEqual([1, 3]);
  });

  it("camada mostra quem pede ação primeiro, com teto", () => {
    const queue = [
      transient(1, "resumo 1", 1),
      transient(2, "resumo 2", 1),
      transient(3, "resumo 3", 1),
      action(4, "erro com saída"),
    ];
    expect(visibleNotices(queue).map((n) => n.id)).toEqual([4, 1, 2]);
    expect(visibleNotices(queue, 10)).toHaveLength(4);
  });

  it("próximo vencimento arma um temporizador só", () => {
    expect(nextNoticeExpiry([action(1, "fica")])).toBeNull();
    expect(
      nextNoticeExpiry([transient(1, "a", 9_000), transient(2, "b", 4_000)]),
    ).toBe(4_000);
  });
});
