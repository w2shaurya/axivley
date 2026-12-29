/** Maps Axivley's movement and view choices to stable protocol keys and assessment routes. */

import type { PoseProtocol } from "./types";

type Protocol = PoseProtocol & {
  label: string;
  queryMovement: "squat" | "arm_raise";
};

export const protocols = {
  "squat-front": { label: "Squat — Front", movement: "squat", requestedView: "front", queryMovement: "squat" },
  "squat-side": { label: "Squat — Side", movement: "squat", requestedView: "side", queryMovement: "squat" },
  "raise-front": { label: "Arm Raise — Front", movement: "arm-raise", requestedView: "front", queryMovement: "arm_raise" },
  "raise-side": { label: "Arm Raise — Side", movement: "arm-raise", requestedView: "side", queryMovement: "arm_raise" },
} as const satisfies Record<string, Protocol>;

export type ProtocolKey = keyof typeof protocols;
export const defaultProtocolKey: ProtocolKey = "squat-front";
export const protocolKeys = Object.keys(protocols) as readonly ProtocolKey[];

/** Look up the protocol for a supported movement and camera view. */
export function protocolKeyFor(movement: PoseProtocol["movement"], view: PoseProtocol["requestedView"]): ProtocolKey {
  return protocolKeys.find((key) => protocols[key].movement === movement && protocols[key].requestedView === view)!;
}

/** Build the assessment link using the query spelling for the selected movement and view. */
export function protocolHref(key: ProtocolKey) {
  const { queryMovement, requestedView } = protocols[key];
  return `/assess?movement=${queryMovement}&view=${requestedView}`;
}

/** Accept one movement and one view. Default to front squat for missing, duplicate or unknown values. */
export function protocolFromQuery(params: Pick<URLSearchParams, "getAll"> | null): ProtocolKey {
  const movements = params?.getAll("movement");
  const views = params?.getAll("view");
  if (movements?.length !== 1 || views?.length !== 1) return defaultProtocolKey;

  return protocolKeys.find((key) => {
    const { queryMovement, requestedView } = protocols[key];
    return queryMovement === movements[0] && requestedView === views[0];
  }) ?? defaultProtocolKey;
}
