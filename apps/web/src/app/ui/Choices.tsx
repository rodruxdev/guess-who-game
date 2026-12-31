import { type ReactNode, useId, useLayoutEffect, useRef } from "react";

interface Props<Value> {
  label: string;
  options: readonly { readonly value: Value; readonly text: ReactNode }[];
  value: Value;
  onChange: (value: Value) => void;
  /**
   * There, only a screen reader needs the label. On a small screen they are one line that scrolls sideways. The step
   * starts at the chosen one.
   */
  isInChat?: boolean;
}

/** A few options side by side. Only one can be chosen. */
export function Choices<Value extends string | number | boolean | null>(props: Props<Value>) {
  const { label, options, value, onChange, isInChat = false } = props;
  const group = useId();
  const line = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // The chosen one in the middle, so both of its neighbours can be seen.
    const chosen = line.current?.querySelector("input:checked")?.closest("label");
    if (line.current && chosen) {
      line.current.scrollLeft = chosen.offsetLeft - (line.current.clientWidth - chosen.offsetWidth) / 2;
    }
  }, [value]);
  return (
    <fieldset className="min-w-0">
      <legend className={isInChat ? "sr-only" : "mb-1.5 text-[15px] text-muted"}>{label}</legend>
      <div
        ref={line}
        className={`relative flex ${
          isInChat
            ? "flex-wrap gap-1.5 text-[15px] small:-mx-4 small:flex-nowrap small:overflow-x-auto small:px-4 small:py-1.5 land:mr-0"
            : "flex-wrap gap-2"
        }`}
      >
        {options.map((option) => (
          <label
            key={String(option.value)}
            className={`relative grid min-h-11 min-w-11 flex-none cursor-pointer place-items-center rounded-md border-2 border-edge has-checked:border-blue has-checked:bg-blue has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue ${
              isInChat ? "px-3" : "px-4"
            }`}
          >
            <input
              type="radio"
              name={group}
              className="sr-only"
              checked={option.value === value}
              data-next={(isInChat && option.value === value) || undefined}
              onChange={() => onChange(option.value)}
            />
            {option.text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
