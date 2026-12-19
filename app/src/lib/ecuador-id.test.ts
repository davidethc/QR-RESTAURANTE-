import { describe, expect, it } from "vitest";
import { checkIdentification, cleanIdentification, detectIdType, isValidCedula, isValidRuc } from "./ecuador-id";

describe("identificación de Ecuador", () => {
  it("limpia espacios, puntos y guiones", () => {
    expect(cleanIdentification(" 171-003.4065 ")).toBe("1710034065");
    expect(cleanIdentification("ab 123")).toBe("AB123");
  });

  it("reconoce el tipo por la cantidad de números", () => {
    expect(detectIdType("1710034065")).toBe("CEDULA");
    expect(detectIdType("1710034065001")).toBe("RUC");
    expect(detectIdType("AB123456")).toBe("PASAPORTE");
  });

  it("cliente nuevo: sin escribir nada ya está elegida la cédula", () => {
    expect(detectIdType("")).toBe("CEDULA");
    expect(detectIdType("11")).toBe("CEDULA");
  });

  it("cédula: módulo 10 y provincia", () => {
    expect(isValidCedula("1710034065")).toBe(true);
    expect(isValidCedula("1710034066")).toBe(false);
    expect(isValidCedula("2510034065")).toBe(false);
    expect(isValidCedula("1770034065")).toBe(false);
  });

  it("RUC de persona natural, sociedad y entidad pública", () => {
    expect(isValidRuc("1710034065001")).toBe(true);
    expect(isValidRuc("1710034065000")).toBe(false);
    expect(isValidRuc("1790016919001")).toBe(true);
    expect(isValidRuc("1790016918001")).toBe(false);
    expect(isValidRuc("1760001550001")).toBe(true);
  });

  it("da un mensaje claro cuando algo no sirve", () => {
    expect(checkIdentification("1710034065")).toEqual({ type: "CEDULA", value: "1710034065", ok: true });
    expect(checkIdentification("17100")).toMatchObject({ ok: false, type: "CEDULA" });
    expect(checkIdentification("17100", "PASAPORTE")).toMatchObject({ ok: true });
    expect(checkIdentification("17100", "CEDULA")).toMatchObject({ ok: false, error: "La cédula tiene 10 números." });
    expect(checkIdentification("9999999999999")).toMatchObject({ ok: false });
    expect(checkIdentification("")).toMatchObject({ ok: false });
    expect(checkIdentification("AB12345")).toMatchObject({ ok: true, type: "PASAPORTE" });
  });
});
