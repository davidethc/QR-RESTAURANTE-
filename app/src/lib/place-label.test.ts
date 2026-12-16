import { describe, expect, it } from "vitest";
import { placeWithName } from "./place-label";

describe("lugar con nombre", () => {
  it("agrega el nombre a la mesa, no a la venta para llevar", () => {
    expect(placeWithName({ place_label: "Mesa 4", table_kind: "TABLE", customer_label: " Ana " })).toBe("Mesa 4 · Ana");
    expect(placeWithName({ place_label: "Mesa 4", table_kind: "TABLE", customer_label: null })).toBe("Mesa 4");
    expect(placeWithName({ place_label: "Para llevar #3 · Luis", table_kind: "COUNTER", customer_label: "Luis" })).toBe("Para llevar #3 · Luis");
  });
});
