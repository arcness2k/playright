import { useEffect, useState, type RefObject } from "react";

export interface StageSize {
  width: number;
  height: number;
}

/**
 * Espaço real do palco, já sem o respiro do CSS (--space-5 nas
 * laterais; em cima e embaixo, o espaço reservado aos indicadores,
 * para eles nunca cobrirem a cifra). É a medida que o plano de
 * layout usa para escolher colunas e fonte; muda com a janela, com a
 * biblioteca aberta/fechada e com a tela cheia.
 */
export function useStageSize(
  stageRef: RefObject<HTMLElement>,
  /** Palco montado? Na primeira abertura ele ainda não existe. */
  enabled = true,
): StageSize | null {
  const [size, setSize] = useState<StageSize | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      setSize({
        width: Math.max(0, stage.clientWidth - 48),
        height: Math.max(0, stage.clientHeight - 120),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stageRef, enabled]);

  return size;
}
