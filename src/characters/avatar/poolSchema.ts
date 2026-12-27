import { z } from "zod";
import { attributesSchema, characterSchema } from "../character";

/**
 * One entry of `pool.json`. `toReview` names the attributes that don't come
 * from the API's own fields and that the owner hasn't confirmed yet.
 * `useNameCard` marks a picture link that is broken at the source: the card
 * shows the name, and nobody asks for the picture.
 */
const poolEntrySchema = z
  .strictObject({
    id: z.string().regex(/^[0-9a-f]{24}$/),
    name: characterSchema.shape.name,
    reviewed: z.boolean(),
    toReview: z.array(z.enum(attributesSchema.keyof().options)),
    useNameCard: z.literal(true).optional(),
    attributes: attributesSchema,
  })
  .refine(({ reviewed, toReview }) => reviewed === (toReview.length === 0), {
    path: ["reviewed"],
    message: "reviewed must be true exactly when toReview is empty",
  });

export const avatarPoolSchema = z.array(poolEntrySchema);
