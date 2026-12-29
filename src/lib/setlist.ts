import {
  parseStored,
  quarantineStored,
  readStoredRaw,
  removeStored,
  writeStored,
} from "./storage";

/**
 * Setlist do dia: as músicas da apresentação, na ordem de tocar. É só uma
 * lista de ids — a música continua morando na biblioteca, com tom,
 * capo e exibição lembrados. Apagar a música tira o id daqui; limpar
 * o setlist não apaga música nenhuma.
 */
export type Setlist = string[];

const SETLIST_KEY = "playright-setlist-v1";

/**
 * Dado guardado é dado, não verdade: id repetido, id de música que não
 * existe mais e lixo de qualquer tipo saem sem quebrar a tela. A ordem
 * de quem sobrou é a ordem que ele montou.
 */
export interface SanitizeSetlistReport {
  setlist: Setlist;
  /** Ids inválidos, duplicados, não-texto ou de música inexistente. */
  dropped: number;
}

export function sanitizeSetlistWithReport(
  value: unknown,
  validIds: ReadonlySet<string>,
): SanitizeSetlistReport {
  if (!Array.isArray(value)) return { setlist: [], dropped: 1 };
  const seen = new Set<string>();
  const setlist: Setlist = [];
  let dropped = 0;
  for (const item of value) {
    if (typeof item !== "string" || !validIds.has(item) || seen.has(item)) {
      dropped += 1;
      continue;
    }
    seen.add(item);
    setlist.push(item);
  }
  return { setlist, dropped };
}

export function sanitizeSetlist(
  value: unknown,
  validIds: ReadonlySet<string>,
): Setlist {
  return sanitizeSetlistWithReport(value, validIds).setlist;
}

/** Marca entra no fim da fila; desmarca sai. Um gesto, sem formulário. */
export function toggleInSetlist(setlist: Setlist, id: string): Setlist {
  return setlist.includes(id)
    ? setlist.filter((item) => item !== id)
    : [...setlist, id];
}

export function removeFromSetlist(setlist: Setlist, id: string): Setlist {
  return setlist.filter((item) => item !== id);
}

/** Sobe ou desce uma posição; nas pontas, não faz nada. */
export function moveInSetlist(
  setlist: Setlist,
  id: string,
  delta: number,
): Setlist {
  const index = setlist.indexOf(id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= setlist.length) return setlist;
  const next = [...setlist];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * Arrastar para a posição: o índice é o lugar final na ordem de tocar
 * (0 = primeira). Fora da faixa, encosta na ponta; id que não existe
 * ou posição igual devolve a lista como está.
 */
export function moveSetlistItemTo(
  setlist: Setlist,
  id: string,
  targetIndex: number,
): Setlist {
  const index = setlist.indexOf(id);
  if (index < 0 || !Number.isFinite(targetIndex)) return setlist;
  const target = Math.max(
    0,
    Math.min(setlist.length - 1, Math.round(targetIndex)),
  );
  if (target === index) return setlist;
  const next = [...setlist];
  next.splice(index, 1);
  next.splice(target, 0, id);
  return next;
}

/**
 * Próxima ou anterior na ordem de tocar. Para nas pontas: depois da
 * última não volta para a primeira sem avisar, no meio da apresentação.
 * Se a música aberta não está no setlist, o gesto leva para a ponta
 * correspondente (próxima = primeira, anterior = última), para entrar
 * no setlist sem caçar o mouse.
 */
export function neighborInSetlist(
  setlist: Setlist,
  currentId: string | null,
  delta: number,
): string | null {
  if (setlist.length === 0) return null;
  const index = currentId ? setlist.indexOf(currentId) : -1;
  if (index < 0) return delta >= 0 ? setlist[0] : setlist[setlist.length - 1];
  const target = index + delta;
  if (target < 0 || target >= setlist.length) return null;
  return setlist[target];
}

/** Posição legível da música aberta: "2 de 4", ou null fora do setlist. */
export function setlistPosition(
  setlist: Setlist,
  currentId: string | null,
): { index: number; total: number; nextId: string | null } | null {
  if (!currentId) return null;
  const index = setlist.indexOf(currentId);
  if (index < 0) return null;
  return {
    index,
    total: setlist.length,
    nextId: setlist[index + 1] ?? null,
  };
}

export interface SetlistRailItem {
  id: string;
  /** Posição na ordem de tocar, começando em 1: é o número do trilho. */
  position: number;
  title: string;
  active: boolean;
}

/**
 * Números do trilho fino da lateral recolhida: um por música do
 * setlist, na sequência, com o título para tooltip e leitor de tela.
 * Sem setlist, nenhum número inventado — o trilho fica só com o
 * botão de expandir. Id sem música correspondente é pulado sem
 * renumerar errado quem sobrou (a posição é a da sequência real).
 */
export function setlistRailItems(
  setlist: Setlist,
  songs: readonly { id: string; title: string }[],
  currentId: string | null,
): SetlistRailItem[] {
  const byId = new Map(songs.map((song) => [song.id, song]));
  const items: SetlistRailItem[] = [];
  setlist.forEach((id, index) => {
    const song = byId.get(id);
    if (!song) return;
    items.push({
      id,
      position: index + 1,
      title: song.title,
      active: id === currentId,
    });
  });
  return items;
}

/**
 * Setlist corrompido ou com id descartado no saneamento vai para a
 * quarentena com o original intacto; ausência e lista íntegra não
 * geram aviso.
 */
export function loadSetlist(validIds: ReadonlySet<string>): Setlist {
  const raw = readStoredRaw(SETLIST_KEY);
  if (raw === null) return [];
  const parsed = parseStored(raw);
  if (!parsed.ok) {
    quarantineStored(
      SETLIST_KEY,
      raw,
      "O setlist guardado estava corrompido e não pôde ser lido",
    );
    return [];
  }
  const report = sanitizeSetlistWithReport(parsed.value, validIds);
  if (report.dropped > 0) {
    quarantineStored(
      SETLIST_KEY,
      raw,
      `O setlist guardado tinha ${report.dropped} id(s) inválido(s), duplicado(s) ou de música inexistente e foi saneado`,
    );
  }
  return report.setlist;
}

/** `false` = não gravou; o setlist vale só para esta sessão. */
export function saveSetlist(setlist: Setlist): boolean {
  try {
    return writeStored(SETLIST_KEY, JSON.stringify(setlist));
  } catch {
    return false;
  }
}

/** Recomeçar do zero: apaga o setlist guardado. */
export function clearSetlistStorage(): boolean {
  return removeStored(SETLIST_KEY);
}
