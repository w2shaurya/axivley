/** Checks Axivley's display precision and strict threshold crossings near rounded boundaries. */

import { expect, it } from "vitest";
import { formatMeasurement, formatTime } from "./numbers";

it("formats display values without changing their precision in data", () => {
  expect(formatMeasurement(29.999999999999986, "%")).toBe("30.0%");
  expect(formatMeasurement(15.000000000000021, "pp")).toBe("+15.0 pp");
  expect(formatMeasurement(-6, "pp")).toBe("-6.0 pp");
  expect(formatMeasurement(12.42, "°")).toBe("12.4°");
  for (const zero of [0, -0]) {
    expect(formatMeasurement(zero, "%")).toBe("0.0%");
    expect(formatMeasurement(zero, "pp")).toBe("0.0 pp");
  }
  for (const missing of [undefined, null, NaN]) {
    expect(formatMeasurement(missing, "%")).toBe("Unavailable");
    expect(formatTime(missing)).toBe("Unavailable");
  }
});

it("keeps strict crossings visible at the display boundary", () => {
  expect(formatMeasurement(10.02, "%", false, [10])).toBe("10.02%");
  expect(formatMeasurement(10.002, "%", false, [10])).toBe("10.002%");
  expect(formatMeasurement(10.00001, "%", false, [10])).toBe(">10.0%");
  expect(formatMeasurement(10, "%", false, [10])).toBe("10.0%");
  expect(formatTime(2000, 1)).toBe("2.0 s");
  expect(formatTime(2000)).toBe("2.000 s");
  expect(formatTime(2400, 2)).toBe("2.40 s");
});
