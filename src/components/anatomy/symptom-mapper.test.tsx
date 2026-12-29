/**
 * Checks Axivley's map and region list for synchronized selection, filtering, keyboard access and
 * protocol links.
 */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import SymptomsPage from "@/app/symptoms/page";
import { anatomyRegions, anatomyScope } from "@/lib/anatomy/regions";

const permittedScope = "This mapper provides educational anatomy and movement context only. For a medical diagnosis or treatment plan, see a qualified clinician.";
const blockedLanguage = [
  /diagnos|treat(?:ment|s|ing)?\b|tend(?:in|on)(?:opath|itis)|impingement|patellofemoral pain|\blabral\b|bursitis|\btear(?:s|ing)?\b|arthritis|syndrome|patholog|thrombos|blood clot/iu,
  /\binjur\w*[ -]+risk|risk[ -]+of[ -]+injur|\b(?:high|low|higher|lower)[ -]+risk\b|\bfault\w*\b|\bcompensat\w*\b|poor[ -]form|incorrect[ -](?:form|posture|movement)|\bdysfunct\w*\b/iu,
  /\b(?:rehab\w*|dosage|prescri\w*|medication|painkillers?|ibuprofen|acetaminophen|physiotherapy|stretching protocol)\b|\b\d+\s*(?:sets?|reps?|times? per (?:day|week)|mg)\b/iu,
];

function regionIndex() {
  return within(screen.getByRole("group", { name: "Find a body area" }));
}

function regionInspector() {
  return within(screen.getByRole("region", { name: "About this area" }));
}

it("keeps the SVG and region index synchronized across front and back views", () => {
  render(<SymptomsPage />);
  expect(screen.getByRole("button", { name: "Front" }).getAttribute("aria-pressed")).toBe("true");
  const front = within(screen.getByRole("group", { name: "Front body map" }));
  expect(front.getByRole("button", { name: "Front of knee" }).getAttribute("aria-pressed")).toBe("true");

  fireEvent.click(front.getByRole("button", { name: "Outer hip" }));
  expect(regionIndex().getByRole("button", { name: "Outer hip" }).getAttribute("aria-pressed")).toBe("true");
  expect(regionInspector().getByRole("heading", { name: "Outer hip" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.queryByRole("group", { name: "Front body map" })).toBeNull();
  expect(screen.getByRole("button", { name: "Back" }).getAttribute("aria-pressed")).toBe("true");
  const back = within(screen.getByRole("group", { name: "Back body map" }));
  const calf = regionIndex().getByRole("button", { name: "Calf and Achilles area" });
  expect(calf).toBeInstanceOf(HTMLButtonElement);
  fireEvent.click(calf);
  expect(back.getByRole("button", { name: "Calf and Achilles area" }).getAttribute("aria-pressed")).toBe("true");
  const care = within(screen.getByRole("region", { name: "When to seek clinical evaluation" }));
  expect(care.getByText(/sudden swelling in one calf/iu)).toBeTruthy();
  expect(care.getByText(/shortness of breath or chest pain/iu)).toBeTruthy();

  const lowerBack = back.getByRole("button", { name: "Lower back" });
  expect(lowerBack.getAttribute("tabindex")).toBe("0");
  lowerBack.focus();
  fireEvent.keyDown(lowerBack, { key: "Enter" });
  expect(regionIndex().getByRole("button", { name: "Lower back" }).getAttribute("aria-pressed")).toBe("true");
  expect(care.getByText(/numbness around the genitals or anus/iu)).toBeTruthy();
  expect(care.getByText(/bladder or bowel control/iu)).toBeTruthy();
  fireEvent.keyDown(back.getByRole("button", { name: "Back of shoulder" }), { key: " " });
  expect(regionInspector().getByRole("heading", { name: "Back of shoulder" })).toBeTruthy();
});

it("filters both controls and preserves a matching selection and its relevant checks", () => {
  render(<SymptomsPage />);
  fireEvent.click(screen.getByRole("button", { name: "Arm Raise checks" }));
  expect(screen.getByRole("button", { name: "Arm Raise checks" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("button", { name: "Front of knee" })).toBeNull();
  expect(regionIndex().getAllByRole("button")).toHaveLength(2);
  expect(regionInspector().getByRole("heading", { name: "Front and outer shoulder" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(regionInspector().getByRole("heading", { name: "Lower back" })).toBeTruthy();
  expect(regionInspector().getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/assess?movement=arm_raise&view=side"]);
  fireEvent.click(screen.getByRole("button", { name: "Squat checks" }));
  expect(regionInspector().getByRole("heading", { name: "Lower back" })).toBeTruthy();
  expect(regionInspector().getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/assess?movement=squat&view=side"]);
  fireEvent.click(screen.getByRole("button", { name: "All regions" }));
  expect(regionIndex().getAllByRole("button")).toHaveLength(6);
});

it("renders the four protocol URLs exactly", () => {
  render(<SymptomsPage />);
  expect(regionInspector().getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/assess?movement=squat&view=front", "/assess?movement=squat&view=side",
  ]);
  fireEvent.click(regionIndex().getByRole("button", { name: "Front and outer shoulder" }));
  expect(regionInspector().getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/assess?movement=arm_raise&view=front", "/assess?movement=arm_raise&view=side",
  ]);
});

it("keeps all region content and rendered mapper copy within the language guardrail", () => {
  expect(anatomyScope).toBe(permittedScope);
  const { container } = render(<SymptomsPage />);
  for (const view of ["front", "back"] as const) {
    fireEvent.click(screen.getByRole("button", { name: view === "front" ? "Front" : "Back" }));
    for (const region of anatomyRegions.filter((entry) => entry.view === view)) {
      fireEvent.click(regionIndex().getByRole("button", { name: region.name }));
      expect(screen.getAllByText(permittedScope, { exact: true })).toHaveLength(1);
      const copy = container.cloneNode(true) as HTMLElement;
      [...copy.querySelectorAll("p")].find((paragraph) => paragraph.textContent === permittedScope)?.remove();
      const visibleCopy = [copy.textContent, ...[...copy.querySelectorAll("[aria-label], [title]")]
        .map((element) => [element.getAttribute("aria-label"), element.getAttribute("title")].join(" "))].join(" ");
      for (const blocked of blockedLanguage) {
        expect(JSON.stringify(region), region.id).not.toMatch(blocked);
        expect(visibleCopy, region.id).not.toMatch(blocked);
      }
    }
  }
});

it.each([permittedScope, "You have shoulder impingement", "High injury risk", "Movement fault", "Do 3 sets daily", "Start this rehabilitation plan"])(
  "flags prohibited wording outside the scope banner (%s)", (text) => {
    expect(blockedLanguage.some((pattern) => pattern.test(text))).toBe(true);
  },
);
