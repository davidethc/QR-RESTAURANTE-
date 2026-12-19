import { beforeEach, describe, expect, it, vi } from "vitest";

function fakeWindow(userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0") {
  const data = new Map<string, string>();
  return {
    navigator: { userAgent },
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

async function load() {
  vi.resetModules();
  return (await import("./printed-comandas")).printedComandas;
}

describe("comandas impresas en este equipo", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.stubGlobal("window", fakeWindow());
  });

  it("recuerda las impresas y la preferencia de imprimir al llegar", async () => {
    const store = await load();
    expect(store.getSnapshot()).toEqual({ printed: new Set(), auto: true, copies: 2 });
    store.markPrinted("t1");
    store.setAuto(false);
    expect(store.getSnapshot().printed.has("t1")).toBe(true);
    expect(store.getSnapshot().auto).toBe(false);
    expect((await load()).getSnapshot().auto).toBe(false);
    store.setAuto(true);
    expect(store.getSnapshot().auto).toBe(true);
  });

  it("saca dos copias, cocina primero, y recuerda si este equipo quiere una sola", async () => {
    const store = await load();
    const { comandaCopies } = await import("./printed-comandas");
    expect(comandaCopies(store.getSnapshot().copies)).toEqual(["kitchen", "cash"]);
    store.setCopies(1);
    expect(comandaCopies(store.getSnapshot().copies)).toEqual([null]);
    expect((await load()).getSnapshot().copies).toBe(1);
    store.setCopies(2);
    expect((await load()).getSnapshot().copies).toBe(2);
  });

  it("en un celular no imprime sola, salvo que la activen", async () => {
    vi.stubGlobal("window", fakeWindow("Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile"));
    const store = await load();
    expect(store.getSnapshot().auto).toBe(false);
    store.setAuto(true);
    expect((await load()).getSnapshot().auto).toBe(true);
  });

  it("solo la primera pestaña reserva el aviso de una comanda", async () => {
    const store = await load();
    expect(store.claim("t1")).toBe(true);
    expect(store.claim("t1")).toBe(false);
    expect(store.claim("t2")).toBe(true);
  });

  it("olvida las impresas después de 36 h", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T10:00:00Z"));
    const store = await load();
    store.markPrinted("vieja");
    vi.setSystemTime(new Date("2026-12-17T23:00:00Z"));
    const fresh = await load();
    expect(fresh.getSnapshot().printed.has("vieja")).toBe(false);
  });
});
