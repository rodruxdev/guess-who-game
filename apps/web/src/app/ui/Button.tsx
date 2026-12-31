import type { ComponentProps } from "react";

const LOOKS = {
  /** The single main action of a step. */
  primary: "bg-orange px-5 text-ink",
  blue: "bg-blue px-5 text-white",
  outline: "border-2 border-blue bg-paper px-4 text-blue",
  /** One of many, such as the questions for a friend. */
  list: "border border-edge bg-white px-3 text-left text-[15px]",
  quiet: "px-1 text-blue underline decoration-2 underline-offset-4",
} as const;

type Props = ComponentProps<"button"> & { look: keyof typeof LOOKS };

export function Button({ look, className = "", ...props }: Props) {
  const hover = look === "quiet" ? "hover:text-ink" : "hover:bg-ink hover:text-white";
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 min-w-11 rounded-md py-2 leading-tight transition-colors disabled:border-line disabled:bg-mist disabled:text-muted aria-disabled:border-line aria-disabled:bg-mist aria-disabled:text-muted ${
        props.disabled || props["aria-disabled"] ? "" : hover
      } ${LOOKS[look]} ${className}`}
    />
  );
}
