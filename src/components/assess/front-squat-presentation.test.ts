/** Checks Axivley's display of strict threshold crossings and small signed changes near zero. */

import { expect, it } from "vitest";
import { directional } from "./front-squat-presentation";

it("keeps a strict crossing and a small signed change visible", () => {
  expect(directional(10.01, "%")).toBe("+10.01%");
  expect(directional(-0.01, "pp")).toBe("-0.01 pp");
  expect(directional(null, "pp")).toBe("Unavailable");
});
