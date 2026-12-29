/**
 * Choose the foreground for a dark or light surface. Hide the decorative SVG from assistive
 * technology because the adjacent text names the brand.
 */
/** Draws Axivley's brand mark for the navigation header. */

export function AxivotLogo({ variant = "dark" }: { variant?: "dark" | "light" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 67" width="32" height="22">
      <path fill={variant === "dark" ? "#F1F5F9" : "#071F31"} d="M8 67 43 0h14l35 67H74L50 16 26 67Z"/>
      <circle cx="50" cy="45" r="9.7" fill="#00B99B"/>
      <path d="M17 5H10Q3.5 5 3.5 12V42Q3.5 49 10 49H13M83 5H90Q96.5 5 96.5 12V42Q96.5 49 90 49H87" fill="none" stroke="#00B99B" strokeWidth="7" strokeLinecap="round"/>
    </svg>
  );
}
