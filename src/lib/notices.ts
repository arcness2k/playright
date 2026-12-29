/**
 * Fila de avisos: feedback nunca desloca nem cobre a cifra.
 *
 * Transitório (fronteira, resumo, confirmação) some sozinho em
 * poucos segundos, sem pedir "Entendi" para o que não pede decisão.
 * Aviso que pede ação (erro com saída, desfazer, backup) fica até a
 * pessoa agir ou dispensar. A camada que desenha isto é flutuante;
 * aqui mora só a regra da fila, testável sem tela.
 */

export type NoticeKind = "transient" | "action";

export interface NoticeItem {
  id: number;
  text: string;
  kind: NoticeKind;
  /** Instante em que some sozinho; null = fica até agir/dispensar. */
  expiresAt: number | null;
  actionLabel?: string;
}

/** Fronteira é sinal seco: aparece, confirma, sai da frente. */
export const TRANSIENT_NOTICE_MS = 4_000;
/** Resumo com número para ler ganha um pouco mais de tempo. */
export const SUMMARY_NOTICE_MS = 7_000;
/** Quantos avisos a camada mostra de uma vez; o resto espera na fila. */
export const MAX_VISIBLE_NOTICES = 3;

export interface EnqueueNoticeOptions {
  /** Pede ação: não expira, só sai agindo ou dispensando. */
  persistent?: boolean;
  /** Tempo do transitório; padrão TRANSIENT_NOTICE_MS. */
  ttlMs?: number;
  actionLabel?: string;
}

/**
 * Entra na fila sem duplicar: repetir o mesmo aviso (Espaço na última
 * tela, de novo) renova o tempo dele em vez de empilhar cópias.
 */
export function enqueueNotice<T extends NoticeItem>(
  notices: readonly T[],
  notice: T,
  now: number,
  ttlMs: number = TRANSIENT_NOTICE_MS,
): T[] {
  const existing = notices.find((item) => item.text === notice.text);
  if (!existing) return [...notices, notice];
  if (existing.kind === "action") return [...notices];
  return notices.map((item) =>
    item.id === existing.id ? { ...item, expiresAt: now + ttlMs } : item,
  );
}

/** Remove os transitórios vencidos; aviso de ação nunca expira. */
export function expireNotices<T extends NoticeItem>(
  notices: readonly T[],
  now: number,
): T[] {
  return notices.filter(
    (item) => item.expiresAt === null || item.expiresAt > now,
  );
}

export function dismissNotice<T extends NoticeItem>(
  notices: readonly T[],
  id: number,
): T[] {
  return notices.filter((item) => item.id !== id);
}

/**
 * O que a camada mostra: quem pede ação primeiro (não pode ficar
 * escondido atrás de resumo), depois os transitórios na ordem em
 * que chegaram, até o teto da camada.
 */
export function visibleNotices<T extends NoticeItem>(
  notices: readonly T[],
  limit: number = MAX_VISIBLE_NOTICES,
): T[] {
  const action = notices.filter((item) => item.kind === "action");
  const transient = notices.filter((item) => item.kind === "transient");
  return [...action, ...transient].slice(0, limit);
}

/** Próximo vencimento da fila, para armar um temporizador só. */
export function nextNoticeExpiry(
  notices: readonly NoticeItem[],
): number | null {
  let next: number | null = null;
  for (const item of notices) {
    if (item.expiresAt === null) continue;
    if (next === null || item.expiresAt < next) next = item.expiresAt;
  }
  return next;
}
