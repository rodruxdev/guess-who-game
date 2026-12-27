import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "three";
import { MIST } from "../paint/palette";
import { chooseQuality, pixelRatio } from "./quality";
import { Stage, type StageState } from "./stage";
import type { SceneQuality } from "../types";

export interface SceneCanvasProps {
  state: StageState;
  quality?: SceneQuality;
  /** Position with visible keyboard focus. */
  focused: number | null;
  onPick: (position: number) => void;
  onReady: () => void;
  onError: () => void;
  onContextChange: (lost: boolean) => void;
}

interface HostProps extends Omit<SceneCanvasProps, "onPick" | "quality"> {
  quality: SceneQuality;
  stageRef: RefObject<Stage | null>;
  onHover: () => void;
}

/** Connects the stage to the React Three Fiber canvas. */
function StageHost({
  state,
  focused,
  quality,
  stageRef,
  onReady,
  onError,
  onContextChange,
  onHover,
}: HostProps) {
  const renderer = useThree((three) => three.gl);
  const scene = useThree((three) => three.scene);
  const camera = useThree((three) => three.camera);
  const size = useThree((three) => three.size);
  const invalidate = useThree((three) => three.invalidate);
  const latest = useRef({ state, size, onReady, onError, onContextChange });
  const announced = useRef(false);

  useEffect(() => {
    latest.current = { state, size, onReady, onError, onContextChange };
  });

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const abort = new AbortController();
    const stage = new Stage(
      { renderer, scene, camera, invalidate: () => invalidate(), quality },
      latest.current.state,
    );
    stage.resize(latest.current.size.width, latest.current.size.height);
    stageRef.current = stage;
    announced.current = false;
    stage.build(abort.signal).then(
      (built) => {
        /* props may have changed while the scene was being painted */
        if (!built) return;
        stage.resize(latest.current.size.width, latest.current.size.height);
        stage.setState(latest.current.state);
      },
      (error: unknown) => {
        if (abort.signal.aborted) return;
        console.warn("The 3D board could not start.", error);
        latest.current.onError();
      },
    );

    const canvas = renderer.domElement;
    const lost = (event: Event) => {
      event.preventDefault();
      stage.setVisible(false);
      latest.current.onContextChange(true);
    };
    const restored = () => {
      stage.restore();
      stage.setVisible(!document.hidden);
      latest.current.onContextChange(false);
    };
    const shown = () => stage.setVisible(!document.hidden);
    shown();
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    document.addEventListener("visibilitychange", shown);
    return () => {
      abort.abort();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      document.removeEventListener("visibilitychange", shown);
      stage.dispose();
      stageRef.current = null;
    };
  }, [renderer, scene, camera, invalidate, quality, stageRef]);

  useEffect(() => {
    stageRef.current?.resize(size.width, size.height);
  }, [size, stageRef]);

  useEffect(() => {
    stageRef.current?.setState(state);
    onHover();
  }, [state, stageRef, onHover]);

  useEffect(() => {
    stageRef.current?.setFocus(focused);
  }, [focused, stageRef]);

  useFrame(() => {
    const stage = stageRef.current;
    if (!stage || document.hidden) return;
    if (stage.update(performance.now())) invalidate();
    if (!announced.current && scene.children.length > 0) {
      announced.current = true;
      /* this frame is drawn right after this callback */
      requestAnimationFrame(() => latest.current.onReady());
    }
  });

  return null;
}

const TAP_DISTANCE = 10;

export default function SceneCanvas({ quality, onPick, ...host }: SceneCanvasProps) {
  const [settings] = useState(() => {
    const chosen = quality ?? chooseQuality();
    return { quality: chosen, dpr: pixelRatio(chosen) };
  });
  const stageRef = useRef<Stage | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);

  const point = (event: React.PointerEvent) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const syncCursor = useCallback(() => {
    if (box.current) box.current.style.cursor = stageRef.current?.active == null ? "" : "pointer";
  }, []);

  return (
    <div
      ref={box}
      className="gw-scene__canvas"
      aria-hidden="true"
      onPointerMove={(event) => {
        if (event.pointerType === "touch") return;
        stageRef.current?.setPointer(point(event));
        syncCursor();
      }}
      onPointerLeave={() => {
        stageRef.current?.setPointer(null);
        syncCursor();
      }}
      onPointerDown={(event) => {
        press.current = event.button === 0 ? point(event) : null;
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
      onPointerUp={(event) => {
        const from = press.current;
        press.current = null;
        const at = point(event);
        if (!from || Math.hypot(at.x - from.x, at.y - from.y) > TAP_DISTANCE) return;
        const position = stageRef.current?.cardAt(at) ?? null;
        if (position !== null && host.state.clickable.has(position)) onPick(position);
      }}
    >
      <Canvas
        flat
        shadows="percentage"
        frameloop="demand"
        dpr={settings.dpr}
        gl={{ antialias: true, alpha: false, stencil: false, powerPreference: "low-power" }}
        resize={{ scroll: false, debounce: 40 }}
        onCreated={({ gl }) => gl.setClearColor(MIST)}
      >
        <StageHost {...host} quality={settings.quality} stageRef={stageRef} onHover={syncCursor} />
      </Canvas>
    </div>
  );
}
