# Design

Kinema uses a warm, matte instrument style. Keep surfaces flat and distinguish controls with spacing, hairline borders, and changes in tone. Reserve color for actions and status.

| Role | Color |
|---|---|
| Canvas and raised surface | `#131312` and `#1B1B19` |
| Hairline border | `#2A2926` |
| Primary ink | `#ECEAE4` |
| Anatomy and overlays | `#F8FAFC` |
| Primary accent | `#3E968C` |
| Quality caution | `#D49B4B` |
| Stop and symptom states | `#D96B6B` |

Use IBM Plex Sans for prose and controls. Use IBM Plex Mono with tabular numerals wherever values need to align. Keep the palette, radii, and type roles in `src/styles/tokens.css` and expose them through semantic classes. Avoid neon glow and glass effects.
