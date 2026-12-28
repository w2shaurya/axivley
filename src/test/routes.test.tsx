import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import AssessPage from "@/app/assess/page";
import HistoryPage from "@/app/history/page";
import Home from "@/app/page";
import MethodologyPage from "@/app/methodology/page";
import SymptomsPage from "@/app/symptoms/page";
import { AppShell } from "@/components/app-shell";

const { usePathname, useSearchParams } = vi.hoisted(() => ({
  usePathname: vi.fn(),
  useSearchParams: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname,
  useSearchParams,
}));

beforeEach(() => {
  usePathname.mockReturnValue("/");
  useSearchParams.mockReturnValue(new URLSearchParams());
});

const routes = [
  ["/", "Axivley", Home],
  ["/assess", "Analyze a movement", AssessPage],
  ["/symptoms", "Explore symptoms", SymptomsPage],
  ["/history", "History", HistoryPage],
] as const;
const scope = "Axivley provides educational 2D movement feedback. This feedback is not a medical diagnosis.";

test.each(routes)("%s has one main landmark, skip link and current navigation item", (path, name, Page) => {
  usePathname.mockReturnValue(path);
  render(
    <AppShell>
      <Page />
    </AppShell>,
  );

  const nav = within(screen.getByRole("navigation", { name: "Primary navigation" }));
  expect(screen.getByRole("link", { name: "Axivley" }).getAttribute("href")).toBe("/");
  expect(nav.getByRole("link", { name: "Try an example" }).getAttribute("href")).toBe("/assess?sample=front-squat");
  for (const [href, label] of routes.slice(1)) {
    expect(nav.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
  }
  const current = nav.getByRole("link", { name });
  expect(nav.getAllByRole("link", { current: "page" })).toEqual([current]);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  const main = screen.getByRole("main");
  expect(main.id).toBe("main-content");
  expect(main.tabIndex).toBe(-1);
  expect(screen.getByRole("link", { name: "Skip to main content" }).getAttribute("href")).toBe("#main-content");
  expect(within(screen.getByRole("contentinfo")).getByText(scope)).toBeTruthy();
});

test("the sample route marks the example active until the user switches to upload", async () => {
  usePathname.mockReturnValue("/assess");
  const query = "sample=front-squat";
  useSearchParams.mockReturnValue(new URLSearchParams(query));
  window.history.replaceState(null, "", "/assess?" + query);
  render(<AppShell><AssessPage /></AppShell>);
  expect(screen.getByRole("heading", { name: "Interactive example" })).toBeTruthy();
  expect(screen.queryByLabelText("Choose your video")).toBeNull();
  const action = await screen.findByRole("button", { name: "Analyze your own video" });
  expect(screen.getByRole<HTMLInputElement>("slider", { name: "Sample timeline" }).valueAsNumber).toBe(2000);
  expect(window.location.search).toBe("");
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Try an example");
  fireEvent.click(action);
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Analyze a movement");
  expect(screen.getByLabelText("Choose your video")).toBeTruthy();
  window.history.replaceState(null, "", "/");
});

test("The mobile menu toggles, returns focus on Escape and closes on navigation", () => {
  const { rerender } = render(<AppShell>{null}</AppShell>);
  const menu = screen.getByRole("button", { name: "Menu", expanded: false });
  const links = screen.getByRole("list");
  expect(menu.getAttribute("aria-controls")).toBe(links.id);
  expect(links.classList.contains("hidden")).toBe(true);
  fireEvent.click(menu);
  expect(screen.getByRole("button", { name: "Close menu", expanded: true })).toBe(menu);
  expect(links.classList.contains("hidden")).toBe(false);
  const history = screen.getByRole("link", { name: "History" });
  history.focus();
  fireEvent.keyDown(history, { key: "Escape" });
  expect(document.activeElement).toBe(menu);
  expect(menu.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(menu);
  fireEvent.click(menu);
  expect(links.classList.contains("hidden")).toBe(true);
  fireEvent.click(menu);
  usePathname.mockReturnValue("/history");
  rerender(<AppShell>{null}</AppShell>);
  expect(screen.getByRole("button", { name: "Menu", expanded: false })).toBeTruthy();
  expect(screen.getByRole("link", { name: "History", current: "page" })).toBeTruthy();
});

test("Home links directly to the workspaces and every recording protocol", () => {
  render(<AppShell><Home /></AppShell>);
  const main = within(screen.getByRole("main"));
  expect(main.getByRole("heading", { level: 1, name: "Understand your movement." })).toBeTruthy();
  const preview = within(main.getByRole("region", { name: "Front squat" }));
  expect(preview.getByText("Synthetic example")).toBeTruthy();
  expect(preview.getByText("3 complete reps")).toBeTruthy();
  expect(preview.getByText(/Rep 1 · 2\.0 s/)).toBeTruthy();
  expect(preview.getByText("Knee position inside the ankle")).toBeTruthy();
  expect(preview.getByText("Right knee and ankle")).toBeTruthy();
  const diagram = preview.getByText("Right knee and ankle").closest("section")!;
  const reference = diagram.querySelector("line[stroke-dasharray]")!;
  expect(["x1", "y1", "x2", "y2"].map(attr => Number(reference.getAttribute(attr)))).toEqual([480, 760, 480, 900]);
  const knee = diagram.querySelector('circle[cy="760"][r="19"]')!;
  expect(Number(knee.getAttribute("cx"))).toBeCloseTo(498);
  expect(diagram.querySelector('circle[cx="480"][cy="900"][r="13"]')).toBeTruthy();
  expect(main.getByText("Analyze squats and overhead arm raises from a short video. Review your reps and see how your movement changes.")).toBeTruthy();
  expect(preview.getByRole("link").getAttribute("href")).toBe("/assess?sample=front-squat");
  const links = [
    ["Read the methodology", "/methodology"],
    ["Analyze a movement", "/assess"],
    ["Try an example", "/assess?sample=front-squat"],
    ["Open interactive example", "/assess?sample=front-squat"],
    ["Explore symptoms", "/symptoms"],
    ["History", "/history"],
    ["Squat — Front", "/assess?movement=squat&view=front"],
    ["Squat — Side", "/assess?movement=squat&view=side"],
    ["Arm Raise — Front", "/assess?movement=arm_raise&view=front"],
    ["Arm Raise — Side", "/assess?movement=arm_raise&view=side"],
  ] as const;
  for (const [name, href] of links) {
    expect(main.getByRole("link", { name: name.includes(" — ") ? new RegExp("^" + name + " ") : name }).getAttribute("href")).toBe(href);
  }
  const camera = within(main.getByRole("region", { name: "Camera setup guide" }));
  fireEvent.click(camera.getByText("Camera setup guide"));
  for (const cue of [/face the camera squarely.*90°/u, /full body in frame/u, /steady surface/u, /even lighting.*contrast/u, /10–25 s.*neutral stand/u]) {
    expect(camera.getByText(cue)).toBeTruthy();
  }
  expect(main.getByText("Your video stays on your device.")).toBeTruthy();
  expect(main.getByText(/movement in 2D for education only/)).toBeTruthy();
  expect(within(screen.getByRole("contentinfo")).getByText(/collects no usage data/u)).toBeTruthy();
});

const forbiddenCopy = [
  /diagnos|impingement|tendinopath|patholog|\b(?:syndrome|tear|torn|damaged)\b/iu,
  /\binjur(?:y|ies)\b|\bhigh[\s_-]+risk\b|\bfault\w*\b|\bhealth[\s_-]+score\b/iu,
  /\b(?:treat(?:ment|ing|s)?|prescri\w*|rehab\w*|clinical recommendation)\b/iu,
];

function findForbiddenCopy(root: HTMLElement) {
  const copy = [
    root.textContent ?? "",
    ...[root, ...root.querySelectorAll("*")].flatMap((element) =>
      ["aria-label", "aria-description", "title", "alt"].map((attribute) => element.getAttribute(attribute) ?? "")),
  ];
  return copy.flatMap((value) => forbiddenCopy.flatMap((pattern) => {
    const match = value.replace(/\s+/gu, " ").match(pattern);
    return match ? [match[0]] : [];
  }));
}

test("Home and shared chrome keep diagnostic, risk, fault and prescription wording out of rendered copy and labels", () => {
  const { container } = render(<AppShell><Home /></AppShell>);
  const copy = container.cloneNode(true) as HTMLElement;
  const disclaimer = within(within(copy).getByRole("contentinfo")).getByText(scope);
  expect(disclaimer.textContent).toBe(scope);
  expect(disclaimer.childNodes).toHaveLength(1);
  disclaimer.textContent = "";
  expect(findForbiddenCopy(copy)).toEqual([]);
});

test.each([scope, "This indicates a tendon tear", "Injury risk", "Movement fault", "Prescribed treatment"])(
  "the language guard catches %j in either visible copy or an accessible label",
  (phrase) => {
    render(<><p>{phrase}</p><button aria-label={phrase}>Review</button></>);
    expect(findForbiddenCopy(screen.getByText(phrase)).length).toBeGreaterThan(0);
    expect(findForbiddenCopy(screen.getByRole("button", { name: phrase })).length).toBeGreaterThan(0);
  },
);

test("Methodology explains the four views and separates held-out testing from development", () => {
  usePathname.mockReturnValue("/methodology");
  render(<AppShell><MethodologyPage /></AppShell>);
  const main = screen.getByRole("main");
  expect(main.id).toBe("main-content");
  expect(screen.getByRole("heading", { level: 1, name: "How Axivley works" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "How it works" }).getAttribute("href")).toBe("/methodology");
  const views = screen.getByRole("columnheader", { name: "Movement" }).closest("table")!;
  expect(within(views).getAllByRole("rowheader")).toHaveLength(4);
  for (const summary of main.querySelectorAll("summary")) fireEvent.click(summary);
  const frozen = screen.getByText("Frozen Kinema v8.5 evaluation").closest("details");
  const development = screen.getByText("Axivley v8.6 development results").closest("details");
  expect(frozen?.textContent).toMatch(/held-out.*22\/24.*22\/22.*13\/24/);
  expect(development?.textContent).toMatch(/reused.*not independent validation of v8.6/);
  expect(screen.getByText("0.8871")).toBeTruthy();
  expect(screen.getByText("-6 pp")).toBeTruthy();
  expect(main.textContent).toMatch(/MediaPipe Pose.*AI assistance/);
  expect(main.textContent).toContain("no clinical validation");
  expect(main.textContent).not.toMatch(/\bMIT\b|admissions?|college applications?|reviewers?|maker portfolio/i);
  expect(findForbiddenCopy(main)).toEqual([]);
});

test("Assess shows the local intake controls and truthful empty state", () => {
  render(<AssessPage />);
  expect(screen.getByRole("heading", { name: "Analyze a movement" })).toBeTruthy();
  expect(screen.getByText("Video stays in this browser.")).toBeTruthy();
  expect(screen.getByLabelText("Choose your video").getAttribute("accept")).toContain(".mov");
  expect(screen.getByRole("group", { name: "Movement and camera angle" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Movement" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Camera angle" })).toBeTruthy();
  expect(screen.getByText(/MP4, MOV or WebM/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Recording checklist" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Analyze video" }) as HTMLButtonElement).disabled).toBe(true);
});

test.each([
  ["movement=squat&view=front", "squat-front"],
  ["movement=squat&view=side", "squat-side"],
  ["view=front&movement=arm_raise", "raise-front"],
  ["movement=arm_raise&view=side&source=mapper", "raise-side"],
] as const)("Assess pre-selects the protocol for query %s", (query, expected) => {
  useSearchParams.mockReturnValue(new URLSearchParams(query));
  render(<AssessPage />);
  expect(screen.getByRole("region", { name: "Your video" }).dataset.protocol).toBe(expected);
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
  expect(screen.getByRole("region", { name: "Your video" }).dataset.protocol).toBe("squat-front");
});

test("The checklist follows both choices and keeps the recording basics visible", () => {
  render(<AssessPage />);
  const checklist = screen.getByRole("region", { name: "Recording checklist" });
  expect(checklist.textContent).toMatch(/Face it squarely.*both hips, knees and ankles.*Squat and stand/);
  fireEvent.change(screen.getByLabelText("Camera angle"), { target: { value: "side" } });
  expect(checklist.textContent).toMatch(/Turn 90°.*near shoulder, hip, knee and ankle/);
  fireEvent.change(screen.getByLabelText("Movement"), { target: { value: "arm-raise" } });
  expect(checklist.textContent).toMatch(/near shoulder, elbow, wrist and hip.*forward and overhead/);
  fireEvent.change(screen.getByLabelText("Camera angle"), { target: { value: "front" } });
  expect(checklist.textContent).toMatch(/both shoulders, elbows and wrists.*out to the sides and overhead/);
  expect(checklist.textContent).toMatch(/head to feet.*even lighting.*10–25 seconds.*standing still/);
});

test("an Assess URL change leaves the manually selected protocol in place", () => {
  useSearchParams.mockReturnValue(new URLSearchParams("movement=arm_raise&view=side"));
  const { rerender } = render(<AssessPage />);
  const picker = screen.getByLabelText<HTMLSelectElement>("Camera angle");
  fireEvent.change(picker, { target: { value: "front" } });
  useSearchParams.mockReturnValue(new URLSearchParams("movement=squat&view=side"));
  rerender(<AssessPage />);
  expect(screen.getByRole("region", { name: "Your video" }).dataset.protocol).toBe("raise-front");
});

test("Symptoms opens the interactive mapper with educational scope", () => {
  render(<SymptomsPage />);
  expect(screen.getByRole("heading", { level: 1, name: "Explore symptoms" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "Front body map" })).toBeTruthy();
  expect(screen.getByText(/educational anatomy and movement context only/iu)).toBeTruthy();
});

test("History shows local review and an Assess link before the first save", () => {
  render(<HistoryPage />);

  expect(screen.getByRole("heading", { level: 1, name: "History" })).toBeTruthy();
  expect(screen.getByText("Saved in this browser only. Videos are never stored.")).toBeTruthy();
  expect(screen.getByText(/^No saved sessions\./)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to Assess" }).getAttribute("href")).toBe("/assess");
});
