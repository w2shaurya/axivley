/** Checks Axivley's symptom draft across map changes, screening, print consent and clearing. */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SymptomsPage from "@/app/symptoms/page";
import { selfReportScope } from "@/lib/symptoms/intake";

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const choice = (name: string, value: string) => {
  fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });
  click("Next");
};

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

it("preserves a draft across map views, flags a screened answer, prints by consent, and deletes the whole draft", () => {
  const url = window.location.href;
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  render(<SymptomsPage />);
  click("Get started");
  choice("Location", "Front of knee");
  choice("Side", "Right");
  choice("Intensity", "6");
  click("Previous");
  click("Next");
  click("Skip");
  choice("Onset", "Suddenly");
  click("Previous");
  click("Next");
  fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
  expect(screen.getByRole("status").textContent).toMatch(/urgent medical advice/i);
  click("Next");
  for (let index = 0; index < 5; index++) click("Skip");
  const note = "private intake sentinel";
  fireEvent.change(screen.getByRole("textbox", { name: "Note (optional)" }), { target: { value: note } });
  click("Stop");
  expect(screen.getByRole("heading", { name: "Review your answers" })).toBeTruthy();
  expect(screen.getByText(note)).toBeTruthy();
  click("Print symptom summary");
  const first = within(document.querySelector<HTMLElement>(".print-document")!);
  expect(first.getByText(selfReportScope)).toBeTruthy();
  expect(first.getByText(/6 \/ 10/)).toBeTruthy();
  expect(first.getByText(/urgent medical advice/i)).toBeTruthy();
  expect(first.queryByText(note)).toBeNull();
  fireEvent(window, new Event("afterprint"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Include my note in this print" }));
  click("Print symptom summary");
  expect(within(document.querySelector<HTMLElement>(".print-document")!).getByText(note)).toBeTruthy();
  expect(print).toHaveBeenCalledTimes(2);
  click("Clear intake");
  expect(document.querySelector(".print-document")).toBeNull();
  expect(screen.queryByText(note)).toBeNull();
  expect(screen.queryByRole("button", { name: "Print symptom summary" })).toBeNull();
  click("Get started");
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Location" }).value).toBe("");
  expect(window.location.href).toBe(url);
  expect(storage).not.toHaveBeenCalled();
});

it("holds the intake location across map filters and starts fresh when another region is selected", () => {
  render(<SymptomsPage />);
  click("Get started");
  choice("Location", "Front of knee");
  choice("Side", "Right");
  click("Arm Raise checks");
  expect(screen.getByText(/Map selection · Front of knee/)).toBeTruthy();
  fireEvent.click(within(screen.getByRole("group", { name: "Find a body area" })).getByRole("button", { name: "Front and outer shoulder" }));
  expect(screen.getByRole("heading", { name: "Describe your symptoms" })).toBeTruthy();
  click("Keep my answers");
  expect(screen.getByText(/Map selection · Front of knee/)).toBeTruthy();
  click("Previous");
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Side" }).value).toBe("Right");
  fireEvent.click(within(screen.getByRole("group", { name: "Find a body area" })).getByRole("button", { name: "Front and outer shoulder" }));
  click("Switch area");
  expect(screen.getByText(/Map selection · Front and outer shoulder/)).toBeTruthy();
  choice("Location", "Front and outer shoulder");
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Side" }).value).toBe("");
});
