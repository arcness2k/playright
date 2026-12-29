/**
 * Geração de leitura: cada vínculo novo, desvincular ou recomeçar
 * avança a geração; resultado de geração velha é descartado, nunca
 * grava nem ressuscita música.
 */
export interface GenerationGuard {
  current(): number;
  advance(): number;
  isCurrent(generation: number): boolean;
}
export function createGenerationGuard(): GenerationGuard {
  let generation = 0;
  return {
    current: () => generation,
    advance: () => ++generation,
    isCurrent: (candidate) => candidate === generation,
  };
}
