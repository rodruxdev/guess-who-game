import { useState } from "react";

/** The picture of a card, or its name in large letters while it loads and if it fails. */
export function CardPicture({ name, url }: { name: string; url: string | null }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = url !== null && loaded === url;
  return (
    <span className="gw-picture" data-state={ready ? "picture" : "name"}>
      {url !== null && failed !== url && (
        <img
          key={url}
          src={url}
          alt=""
          crossOrigin="anonymous"
          decoding="async"
          draggable={false}
          hidden={!ready}
          onLoad={() => setLoaded(url)}
          onError={() => setFailed(url)}
        />
      )}
      <span className="gw-picture__name">{name}</span>
    </span>
  );
}
