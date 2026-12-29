/** The rules write their types as read-only. Everything else has to be the same. */
export type Plain<T> = T extends readonly (infer Item)[]
  ? Plain<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Plain<T[Key]> }
    : T;

function objectsIn(value: unknown): object[] {
  if (typeof value !== "object" || value === null) return [];
  const inner = Object.values(value).flatMap(objectsIn);
  return Array.isArray(value) ? inner : [value, ...inner];
}

/** One copy of the message for each object inside it, where that object has a field nobody knows. */
export const withUnknownField = (message: unknown): unknown[] =>
  objectsIn(message).map((_, index) => {
    const copy = structuredClone(message);
    Object.assign(objectsIn(copy)[index] ?? {}, { extra: "id-00" });
    return copy;
  });
