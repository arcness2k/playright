/**
 * Lateral recolhível: expandida é preparação (biblioteca, setlist,
 * busca); recolhida vira um trilho fino com os números do setlist,
 * para trocar de música sem sair do palco e devolver a largura à
 * cifra. A escolha fora do palco é lembrada; no palco o trilho é o
 * padrão, porque ali quem manda é a música.
 */
const SIDEBAR_KEY = "playright-sidebar-v1";

/**
 * Dado guardado é dado, não verdade: só `true` recolhe. Qualquer
 * outra coisa — lixo, versão antiga, ausência — abre expandida, que
 * é onde quem chega pela primeira vez se orienta.
 */
export function sanitizeSidebarCollapsed(value: unknown): boolean {
  return value === true;
}

export function loadSidebarCollapsed(): boolean {
  try {
    const raw = localStorage.getItem(SIDEBAR_KEY);
    if (!raw) return false;
    return sanitizeSidebarCollapsed(JSON.parse(raw) as unknown);
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_KEY, JSON.stringify(collapsed));
  } catch {
    // Sem persistência, a escolha vale só para esta sessão.
  }
}

/** Recomeçar do zero: lateral volta expandida, como na instalação. */
export function clearSidebarCollapsed(): void {
  try {
    localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    // Sem armazenamento, o estado em memória já foi limpo por quem chama.
  }
}
