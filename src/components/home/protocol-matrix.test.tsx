import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ProtocolMatrix } from "./protocol-matrix";

it("explains the front squat scales", () => {
  render(<ProtocolMatrix />);
  expect(screen.getByText(/neutral pelvic width.*percentage points/)).toBeTruthy();
});
