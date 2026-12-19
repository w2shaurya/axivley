import { render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import AssessPage from "@/app/assess/page";
import HistoryPage from "@/app/history/page";
import Home from "@/app/page";
import SymptomsPage from "@/app/symptoms/page";
import { AppShell } from "@/components/app-shell";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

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
  expect(privacy.textContent).toContain("does not accept videos or collect usage data");
});

test.each([
  ["Assess movement", AssessPage, "Planned for the squat workflow milestone."],
  ["Map symptoms", SymptomsPage, "Planned for the independent anatomy mapper milestone."],
  ["Review history", HistoryPage, "Planned for the local history and benchmark milestone."],
] as const)("%s shows its pending milestone", (title, Page, milestone) => {
  render(<Page />);

  expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
  expect(screen.getByText("Not yet implemented")).toBeTruthy();
  expect(screen.getByText(milestone)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Back to Home" }).getAttribute("href")).toBe("/");
});
