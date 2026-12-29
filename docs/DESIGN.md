# Axivley design

Use IBM Plex Sans for labels and prose. Use IBM Plex Mono with tabular numerals for times and measurements. Keep controls at least 44 px high where space permits. Use 8 px corners for controls and 12 px corners for panels.

| Role | Color |
|---|---|
| Canvas | `#0A1420` |
| Panel | `#102232` |
| Elevated surface | `#193346` |
| Brand navy and button text | `#071F31` |
| Brand teal, links and focus outlines | `#00B99B` |
| Primary text and overlay | `#F1F5F9` |
| Secondary text and slate trace | `#A8BAC9` |
| Caution | `#FBBF24` |
| Error | `#F87171` |
| Interactive border | `#68859B` |
| Decorative divider | `#294256` |
| Primary action | `#00BD9E` |
| Primary action on hover | `#00C9A8` |
| Primary action while pressed | `#00BE9F` |

Use the tokens in `src/styles/tokens.css`. The brand teal gives navy text a contrast ratio of 6.73:1. The brighter action colors give navy text at least 7:1 in every enabled state. Interactive borders reach 3.38:1 or higher on all three surfaces. Reserve the divider for decoration.

Use a 2 px focus outline with a 2 px offset. Pair status colors with text. Keep the selected state visible in forced colors and respect reduced-motion preferences.
