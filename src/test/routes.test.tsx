import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import AssessPage from "@/app/assess/page";
import HistoryPage from "@/app/history/page";
import Home from "@/app/page";
import SymptomsPage from "@/app/symptoms/page";
import { AppShell } from "@/components/app-shell";

const { useSearchParams } = vi.hoisted(() => ({ useSearchParams: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/",
  useSearchParams,
}));

beforeEach(() => {
  useSearchParams.mockReturnValue(new URLSearchParams());
});

test("the landing shell provides navigation and explains the preview's privacy", () => {
  render(
    <AppShell>
      <Home />
    </AppShell>,
  );

  const nav = within(screen.getByRole("navigation", { name: "Primary navigation" }));
  expect(nav.getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe("page");
  expect(nav.getByRole("link", { name: "Assess" }).getAttribute("href")).toBe("/assess");
  expect(nav.getByRole("link", { name: "Symptoms" }).getAttribute("href")).toBe("/symptoms");
  expect(nav.getByRole("link", { name: "History" }).getAttribute("href")).toBe("/history");

  const privacy = screen.getByRole("complementary", { name: "On-device privacy" });
  expect(privacy.textContent).toContain("Video stays in this browser. Kinema collects no usage data.");
});

test("Assess shows the local intake controls and truthful empty state", () => {
  render(<AssessPage />);
  expect(screen.getByRole("heading", { name: "Assess movement" })).toBeTruthy();
  expect(screen.getByText("Video stays in this browser.")).toBeTruthy();
  expect(screen.getByLabelText("Video file").getAttribute("accept")).toContain(".mov");
  expect(screen.getByLabelText("Movement and requested view")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "No video selected" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Extract pose" }) as HTMLButtonElement).disabled).toBe(true);
});

test.each([
  ["movement=squat&view=front", "squat-front"],
  ["movement=squat&view=side", "squat-side"],
  ["view=front&movement=arm_raise", "raise-front"],
  ["movement=arm_raise&view=side&source=mapper", "raise-side"],
] as const)("Assess pre-selects the protocol for query %s", (query, expected) => {
  useSearchParams.mockReturnValue(new URLSearchParams(query));
  render(<AssessPage />);
  expect((screen.getByLabelText("Movement and requested view") as HTMLSelectElement).value).toBe(expected);
});

test.each([
  "",
  "movement=arm_raise",
  "view=side",
  "movement=arm_raise&view=back",
  "movement=arm-raise&view=front",
  "movement=ARM_RAISE&view=front",
  "movement=arm_raise&view=",
  "movement=arm_raise&view=%E0%A4%A",
  "movement=arm_raise&movement=arm_raise&view=side",
  "movement=arm_raise&view=side&view=front",
  "movement[]=arm_raise&view=side",
] as const)("Assess uses the default for invalid or incomplete query %j", (query) => {
  useSearchParams.mockReturnValue(new URLSearchParams(query));
  render(<AssessPage />);
  expect((screen.getByLabelText("Movement and requested view") as HTMLSelectElement).value).toBe("squat-front");
});

test("an Assess URL change leaves the manually selected protocol in place", () => {
  useSearchParams.mockReturnValue(new URLSearchParams("movement=arm_raise&view=side"));
  const { rerender } = render(<AssessPage />);
  const picker = screen.getByLabelText<HTMLSelectElement>("Movement and requested view");
  fireEvent.change(picker, { target: { value: "raise-front" } });
  useSearchParams.mockReturnValue(new URLSearchParams("movement=squat&view=side"));
  rerender(<AssessPage />);
  expect(picker.value).toBe("raise-front");
});

test("Symptoms opens the interactive mapper with educational scope", () => {
  render(<SymptomsPage />);
  expect(screen.getByRole("heading", { level: 1, name: "Map symptoms" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "Front body map" })).toBeTruthy();
  expect(screen.getByText(/educational anatomy and movement context only/iu)).toBeTruthy();
});

test("History shows local review and an Assess link before the first save", () => {
  render(<HistoryPage />);

  expect(screen.getByRole("heading", { level: 1, name: "Review history" })).toBeTruthy();
  expect(screen.getByText("Saved in this browser only. Videos are never stored.")).toBeTruthy();
  expect(screen.getByText(/^No saved sessions\./)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to Assess" }).getAttribute("href")).toBe("/assess");
});
