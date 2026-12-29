/** How a place or some work is written in Redis: its type and its id, such as "game:1b9d". */
export const nameOf = ({ type, id }: { type: string; id: string }) => `${type}:${id}`;

export function named<Type extends string>(name: string): { type: Type; id: string } {
  const [type, id] = name.split(":") as [Type, string];
  return { type, id };
}
