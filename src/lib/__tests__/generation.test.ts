import { describe, expect, it } from "vitest";
import { createGenerationGuard } from "../generation";

describe("geração de leitura da pasta", () => {
  it("resultado velho não é mais corrente depois de desvincular/trocar", () => {
    const guard = createGenerationGuard();
    const reading = guard.current();
    guard.advance(); // desvinculou no meio da leitura
    expect(guard.isCurrent(reading)).toBe(false);
    const next = guard.advance(); // nova pasta
    expect(guard.isCurrent(next)).toBe(true);
    expect(guard.isCurrent(reading)).toBe(false);
  });
});
