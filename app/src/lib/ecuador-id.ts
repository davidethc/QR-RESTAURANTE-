/**
 * Cédula, RUC y pasaporte de Ecuador: limpiar, reconocer el tipo y revisar
 * el dígito verificador (mismas reglas que pide el SRI para facturar).
 */

export type IdType = "CEDULA" | "RUC" | "PASAPORTE";

export const ID_TYPE_LABEL: Record<IdType, string> = {
  CEDULA: "Cédula",
  RUC: "RUC",
  PASAPORTE: "Pasaporte",
};

/** Sin espacios, puntos ni guiones; letras en mayúscula. */
export function cleanIdentification(raw: string): string {
  return raw.replace(/[\s.-]/g, "").toUpperCase();
}

/**
 * Vacío o hasta 10 números es cédula (lo más común, por eso es la primera
 * opción) y de 11 a 13 es RUC. Con letras es pasaporte (un pasaporte solo
 * con números se elige a mano).
 */
export function detectIdType(raw: string): IdType {
  const id = cleanIdentification(raw);
  if (/^\d{0,10}$/.test(id)) return "CEDULA";
  if (/^\d{11,13}$/.test(id)) return "RUC";
  return "PASAPORTE";
}

/** Provincias 01–24, y 30 para ecuatorianos registrados en el exterior. */
function validProvince(id: string): boolean {
  const p = Number(id.slice(0, 2));
  return (p >= 1 && p <= 24) || p === 30;
}

/** Módulo 10 de la cédula (y del RUC de persona natural). */
function modulo10(first9: string, check: number): boolean {
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(first9[i]) * (i % 2 === 0 ? 2 : 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === check;
}

/** Módulo 11 con coeficientes (RUC de sociedades y entidades públicas). */
function modulo11(digits: string, coefficients: number[], check: number): boolean {
  const sum = coefficients.reduce((acc, c, i) => acc + c * Number(digits[i]), 0);
  const rest = sum % 11;
  const expected = rest === 0 ? 0 : 11 - rest;
  return expected === check;
}

export function isValidCedula(raw: string): boolean {
  const id = cleanIdentification(raw);
  if (!/^\d{10}$/.test(id) || !validProvince(id)) return false;
  if (Number(id[2]) > 5) return false;
  return modulo10(id.slice(0, 9), Number(id[9]));
}

export function isValidRuc(raw: string): boolean {
  const id = cleanIdentification(raw);
  if (!/^\d{13}$/.test(id) || !validProvince(id)) return false;
  const third = Number(id[2]);
  if (third < 6) {
    return id.slice(10) !== "000" && modulo10(id.slice(0, 9), Number(id[9]));
  }
  if (third === 6) {
    return id.slice(9) !== "0000" && modulo11(id, [3, 2, 7, 6, 5, 4, 3, 2], Number(id[8]));
  }
  if (third === 9) {
    return id.slice(10) !== "000" && modulo11(id, [4, 3, 2, 7, 6, 5, 4, 3, 2], Number(id[9]));
  }
  return false;
}

export type IdCheck = { type: IdType; value: string; ok: true } | { type: IdType; value: string; ok: false; error: string };

/** Lo que el formulario necesita: tipo reconocido, número limpio y si sirve. */
export function checkIdentification(raw: string, forcedType?: IdType): IdCheck {
  const value = cleanIdentification(raw);
  const type = forcedType ?? detectIdType(value);
  if (value === "") return { type, value, ok: false, error: "Escribe la cédula, el RUC o el pasaporte." };
  if (value === "9999999999" || value === "9999999999999") {
    return { type, value, ok: false, error: "Ese número es de consumidor final: no hace falta crear el cliente." };
  }
  if (type === "CEDULA") {
    if (!/^\d{10}$/.test(value)) return { type, value, ok: false, error: "La cédula tiene 10 números." };
    if (!isValidCedula(value)) return { type, value, ok: false, error: "Esa cédula no es válida. Revisa los números." };
  } else if (type === "RUC") {
    if (!/^\d{13}$/.test(value)) return { type, value, ok: false, error: "El RUC tiene 13 números." };
    if (!isValidRuc(value)) return { type, value, ok: false, error: "Ese RUC no es válido. Revisa los números." };
  } else if (!/^[A-Z0-9]{3,20}$/.test(value)) {
    return { type, value, ok: false, error: "El pasaporte tiene entre 3 y 20 letras o números." };
  }
  return { type, value, ok: true };
}
