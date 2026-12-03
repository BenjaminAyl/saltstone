import { describe, expect, it } from "vitest";

import { slotFromX } from "./GameView";

describe("slotFromX", () => {
  const centers = [100, 200, 300];
  it("counts minions to the left of the drop", () => {
    expect(slotFromX(50, centers, [0, 1, 2, 3])).toBe(0);
    expect(slotFromX(150, centers, [0, 1, 2, 3])).toBe(1);
    expect(slotFromX(250, centers, [0, 1, 2, 3])).toBe(2);
    expect(slotFromX(999, centers, [0, 1, 2, 3])).toBe(3);
  });
  it("clamps to the legal positions", () => {
    expect(slotFromX(999, centers, [0, 1])).toBe(1);
    expect(slotFromX(10, [], [0])).toBe(0);
  });
});
