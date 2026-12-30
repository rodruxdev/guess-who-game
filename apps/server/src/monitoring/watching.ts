type Method = (...args: unknown[]) => unknown;

const isMethod = (value: unknown): value is Method => typeof value === "function";
const isPlainObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !(value instanceof Promise);

/**
 * The same object, where `around` decides how each of its methods is called. Also the ones of the objects that
 * it has or gives, whose names are paths such as "gameStore.save".
 */
export function watched<Service extends object>(
  service: Service,
  around: (name: string, call: () => unknown) => unknown,
  path = "",
): Service {
  const deeper = (name: string, value: unknown) =>
    isPlainObject(value) ? watched(value, around, `${path}${name}.`) : value;
  return new Proxy(service, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name);
      if (typeof name !== "string") return value;
      if (!isMethod(value)) return deeper(name, value);
      // With the real object as `this`.
      return (...args: unknown[]) => deeper(name, around(`${path}${name}`, () => Reflect.apply(value, target, args)));
    },
  });
}

/** For some methods of an object, what to do with the result of each call that goes well, and with what it received. */
export type Looks<Service> = {
  readonly [Name in keyof Service]?: Service[Name] extends (...args: infer Args) => Promise<infer Result>
    ? (result: Result, ...args: Args) => void
    : never;
};

/** The same object, where those functions look at the calls. */
export function lookedAt<Service extends object>(service: Service, looks: Looks<Service>): Service {
  return new Proxy(service, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name);
      const look = Object.hasOwn(looks, name) ? (Reflect.get(looks, name) as (...told: unknown[]) => void) : null;
      if (!look || !isMethod(value)) return value;
      return async (...args: unknown[]) => {
        const result = await Reflect.apply(value, target, args);
        look(result, ...args);
        return result;
      };
    },
  });
}
