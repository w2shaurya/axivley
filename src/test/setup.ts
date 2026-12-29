/** Resets the rendered DOM after each Axivley test to isolate component state and focus. */

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);
