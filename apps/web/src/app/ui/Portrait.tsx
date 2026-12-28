import { useState } from "react";
import type { Character } from "@whox-that/core/characters";

interface Props {
  character: Character;
  className: string;
}

/** Decorative: the name is always written next to it. Without a picture it shows the initial. */
export function Portrait({ character: { name, pictureUrl }, className }: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center overflow-hidden rounded-[5px] border border-edge bg-parchment font-semibold text-ink ${className}`}
    >
      {pictureUrl !== null && failedUrl !== pictureUrl ? (
        <img
          src={pictureUrl}
          alt=""
          crossOrigin="anonymous"
          decoding="async"
          className="size-full object-cover object-[50%_15%]"
          onError={() => setFailedUrl(pictureUrl)}
        />
      ) : (
        [...name][0]
      )}
    </span>
  );
}
