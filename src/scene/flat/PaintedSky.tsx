import { useEffect, useRef } from "react";
import { inChunks, penOf } from "../paint/paint";

const SIZE = 1000;

/** The sky of the 3D scene for the board without WebGL. The colors behind it show until it is painted. */
export function PaintedSky() {
  const target = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      const { paintSheet, SKY_SHEETS } = await import("../paint/sky");
      const pen = target.current && penOf(target.current);
      if (!pen || abort.signal.aborted) return;
      await inChunks(
        SKY_SHEETS.map((sheet) => () =>
          paintSheet(sheet, SIZE, (source) => {
            pen.drawImage(source, 0, 0);
            source.width = source.height = 0;
          }),
        ),
        abort.signal,
        { gentle: true },
      );
    })();
    return () => abort.abort();
  }, []);
  return <canvas ref={target} className="gw-sky" width={SIZE} height={SIZE} aria-hidden="true" />;
}
