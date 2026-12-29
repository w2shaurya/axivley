/** Checks Axivley's front squat guide for the distinction between position and change from standing. */

import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ProtocolMatrix } from "./protocol-matrix";

it("explains the front squat scales", () => {
  render(<ProtocolMatrix />);
  fireEvent.click(screen.getByText("Measurement units and limits"));
  expect(screen.getByText(/neutral pelvic width.*percentage points/)).toBeTruthy();
});
