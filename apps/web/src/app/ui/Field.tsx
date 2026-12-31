import { type ComponentProps, type ReactNode, useId } from "react";

interface Props extends ComponentProps<"input"> {
  label: string;
  /** What is wrong with it. */
  error: string | null;
  /** The id of something else that a screen reader reads with it. */
  describedBy?: string;
  /** Next to it, such as its button. */
  children?: ReactNode;
}

/** A line of text to write, with its name over it and its error under it. */
export function Field({ label, error, describedBy, children, className = "", ...props }: Props) {
  const id = useId();
  const errorId = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] text-muted">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error !== null}
          aria-describedby={error === null ? describedBy : errorId}
          {...props}
          className={`min-h-12 w-full min-w-0 rounded-md border-2 border-edge bg-white px-3.5 placeholder:text-hint aria-invalid:border-error ${className}`}
        />
        {children}
      </div>
      {error !== null && (
        <p id={errorId} role="alert" className="mt-1.5 text-[15px] text-error">
          {error}
        </p>
      )}
    </div>
  );
}
