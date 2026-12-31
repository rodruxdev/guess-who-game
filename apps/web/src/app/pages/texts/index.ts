import type { Language } from "@whox-that/core/shared";
import { en } from "./en";
import { es } from "./es";
import { pt } from "./pt";
import type { Texts } from "./types";

/** They must only say what is true: docs/architecture.md, "The pages about privacy and for parents". */
export const TEXTS: Readonly<Record<Language, Texts>> = { es, pt, en };
