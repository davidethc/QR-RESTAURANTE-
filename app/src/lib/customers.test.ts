import { describe, expect, it } from "vitest";
import { customerInitials, formatClock, formatShortDate } from "./customers";

describe("iniciales del cliente", () => {
  it("usa nombre y apellido", () => {
    expect(customerInitials("Juan Pérez")).toBe("JP");
    expect(customerInitials("María José Pérez López")).toBe("MP");
    expect(customerInitials("Ana")).toBe("AN");
    expect(customerInitials("Comercial S.A.")).toBe("CS");
    expect(customerInitials("  ")).toBe("?");
  });
});

describe("fechas cortas", () => {
  it("muestra día y mes, y el año solo si no es el actual", () => {
    const now = new Date("2026-12-16T18:00:00Z");
    expect(formatShortDate("2026-12-16T18:44:00Z", "America/Guayaquil", now)).toBe("16 dic");
    expect(formatShortDate("2025-03-02T18:44:00Z", "America/Guayaquil", now)).toMatch(/^2 mar.* 2025$/);
    expect(formatClock("2026-12-16T18:44:00Z", "America/Guayaquil")).toBe("13:44");
  });
});
