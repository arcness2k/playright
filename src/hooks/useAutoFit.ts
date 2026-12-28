import { useEffect, useState, type RefObject } from "react";
import type { Settings, Song } from "../lib/songs";

/** Piso de leitura ao vivo: abaixo disso, rola em vez de encolher. */
const MIN_FIT_FONT = 12;

/** Ajuste automático: maior fonte que ainda cabe a música inteira na tela. */
export function useAutoFit(
  stageRef: RefObject<HTMLElement>,
  current: Song | null,
  lines: string[],
  settings: Settings,
  stageMode: boolean,
) {
  const [fit, setFit] = useState<{ size: number; fits: boolean } | null>(null);

  useEffect(() => {
    if (!settings.autoFit || !current) {
      setFit(null);
      return;
    }
    const compute = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const linesPerColumn = Math.ceil(lines.length / settings.columns);
      const longest = Math.max(...lines.map((line) => line.length), 1);
      const byHeight =
        stage.clientHeight / (linesPerColumn * settings.lineSpacing);
      const byWidth =
        (stage.clientWidth / settings.columns - 24) / (longest * 0.6);
      const ideal = Math.floor(Math.min(byHeight, byWidth));
      setFit({
        size: Math.max(MIN_FIT_FONT, Math.min(28, ideal)),
        fits: ideal >= MIN_FIT_FONT,
      });
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [
    stageRef,
    current,
    lines,
    settings.autoFit,
    settings.columns,
    settings.lineSpacing,
    stageMode,
  ]);

  const fontSize = settings.autoFit && fit ? fit.size : settings.fontSize;
  const doesNotFit = settings.autoFit && fit !== null && !fit.fits;

  return { fontSize, doesNotFit };
}
