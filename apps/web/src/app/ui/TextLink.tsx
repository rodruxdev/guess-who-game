import type { ComponentProps } from "react";

/** A link that looks like a quiet button, and is as easy to touch. */
export const TextLink = ({ className = "", ...props }: ComponentProps<"a">) => (
  <a
    {...props}
    className={`inline-flex min-h-11 items-center text-blue underline decoration-2 underline-offset-4 hover:text-ink ${className}`}
  />
);
