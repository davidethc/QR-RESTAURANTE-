import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

const mocks = vi.hoisted(() => ({ claims: vi.fn(), device: vi.fn(), signOut: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/devices/service", () => ({ checkDevice: mocks.device }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: mocks.claims, signOut: mocks.signOut },
    from: mocks.from,
    rpc: mocks.rpc,
  }),
}));

beforeEach(() => {
  mocks.device.mockReset();
  mocks.signOut.mockReset();
  mocks.from.mockReset();
  mocks.rpc.mockReset();
  mocks.claims.mockReset().mockResolvedValue({ data: { claims: { sub: "user" } } });
});
const request = (path: string) => new NextRequest(`https://example.com${path}`);

describe("proxy: solo sesión", () => {
  it("con sesión deja pasar y NO lee al miembro (el permiso lo aplica cada página)", async () => {
    for (const path of ["/orders", "/cash", "/today?entrada=1", "/menu"]) {
      const response = await proxy(request(path));
      expect(response.headers.get("location")).toBeNull();
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("sin autenticación va al login", async () => {
    mocks.claims.mockResolvedValue({ data: null });
    expect((await proxy(request("/cash"))).headers.get("location")).toBe("https://example.com/login");
  });
});

describe("proxy: raíz del dominio", () => {
  it("redirige a HOME_PATH sin consultar la sesión; sin configurar, a la carta de la demo", async () => {
    vi.stubEnv("HOME_PATH", "/today?entrada=1");
    expect((await proxy(request("/"))).headers.get("location")).toBe("https://example.com/today?entrada=1");
    vi.stubEnv("HOME_PATH", "");
    expect((await proxy(request("/"))).headers.get("location")).toBe("https://example.com/r/omm-siri");
    vi.unstubAllEnvs();
    expect(mocks.claims).not.toHaveBeenCalled();
  });
});

describe("proxy: dispositivos vinculados (M10)", () => {
  const withCookie = (path: string) =>
    new NextRequest(`https://example.com${path}`, { headers: { cookie: `monky_device=${"c".repeat(64)}` } });
  it("dispositivo revocado: cierra sesión, borra la cookie y manda a /pin", async () => {
    mocks.device.mockResolvedValue({ state: "revoked" });
    const response = await proxy(withCookie("/orders"));
    expect(mocks.signOut).toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("https://example.com/pin?motivo=revocado");
    expect(response.headers.get("set-cookie")).toContain("monky_device=;");
  });
  it("dispositivo válido o no verificable no corta la sesión", async () => {
    for (const state of [{ state: "valid" }, { state: "unavailable" }]) {
      mocks.device.mockResolvedValue(state);
      expect((await proxy(withCookie("/orders"))).headers.get("location")).toBeNull();
    }
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
  it("sin cookie no consulta dispositivos", async () => {
    await proxy(request("/orders"));
    expect(mocks.device).not.toHaveBeenCalled();
  });
});
