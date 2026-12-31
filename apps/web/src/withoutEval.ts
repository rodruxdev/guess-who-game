import { z } from "zod";

/*
 * To check faster, zod tries to turn a text into code. The policy of the page refuses it. zod also works without that,
 * but the browser would report the try as an attack. zod looks at this when a schema is created, so this file goes first.
 */
z.config({ jitless: true });
