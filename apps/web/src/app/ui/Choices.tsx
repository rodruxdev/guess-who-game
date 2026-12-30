import { type ReactNode, useId } from "react";

interface Props<Value> {
  label: string;
  options: readonly { readonly value: Value; readonly text: ReactNode; readonly lang?: string }[];
  value: Value;
  onChange: (value: Value) => void;
}

/** A few options side by side. Only one can be chosen. */
export function Choices<Value extends string | number | boolean | null>({ label, options, value, onChange }: Props<Value>) {
  const group = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-[15px] text-muted">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={String(option.value)}
            lang={option.lang}
            className="relative grid min-h-11 cursor-pointer place-items-center rounded-md border-2 border-edge px-4 has-checked:border-blue has-checked:bg-blue has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue"
          >
            <input
              type="radio"
              name={group}
              className="sr-only"
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
