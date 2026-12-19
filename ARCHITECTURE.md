# Architecture

The Day 1 app contains the route shell and shared styles. These are the proposed boundaries for later work.

| Location | Responsibility |
|---|---|
| `src/lib/video` | Browser video capture, decoding, and frame timing. |
| `src/lib/pose` | Landmark extraction and pose-specific quality checks. |
| `src/lib/biomechanics` | Pure TypeScript calculations over numeric inputs. |
| `src/lib/assessment` | Deterministic rules over quality checks and movement measures. |
| `src/lib/storage` | IndexedDB access and local record deletion. |
| `src/lib/benchmark` | Serialization of benchmark predictions for export. |
| `src/components` | Shared UI and presentation. |
| `src/styles/tokens.css` | Semantic design tokens. |

The UI connects the modules. Biomechanics and assessment code do not depend on browser APIs, rendering, or persistence. Storage and export consume results through explicit interfaces.
