import type { RoomSpec } from "../game/build";
import { ROOMS_A } from "./a";
import { ROOMS_B } from "./b";
import { ROOMS_C } from "./c";
import { ROOMS_D } from "./d";
import { ROOMS_E } from "./e";

export const SPECS: RoomSpec[] = [...ROOMS_A, ...ROOMS_B, ...ROOMS_C, ...ROOMS_D, ...ROOMS_E];
