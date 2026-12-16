import { afterEach, describe, expect, it, vi } from "vitest";
import { publicStorageUrl, serverCookieOptions, serverSupabaseUrl } from "./config";

describe("config de Supabase", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sin URL interna, el servidor usa la pública (Vercel)", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("SUPABASE_INTERNAL_URL", "");
    expect(serverSupabaseUrl()).toBe("https://abc.supabase.co");
    expect(serverCookieOptions()).toBeUndefined();
  });

  it("con URL interna, el servidor va por dentro y la cookie sigue siendo la pública", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://api-raices.example.com");
    vi.stubEnv("SUPABASE_INTERNAL_URL", "http://supabase-envoy:8000");
    expect(serverSupabaseUrl()).toBe("http://supabase-envoy:8000");
    expect(serverCookieOptions()).toEqual({ name: "sb-api-raices-auth-token" });
  });

  it("las fotos se guardan con la URL pública, nunca la interna", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://api-raices.example.com/");
    vi.stubEnv("SUPABASE_INTERNAL_URL", "http://supabase-envoy:8000");
    expect(publicStorageUrl("product-images", "r1/plato 1.jpg")).toBe(
      "https://api-raices.example.com/storage/v1/object/public/product-images/r1/plato%201.jpg"
    );
  });
});
