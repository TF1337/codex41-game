import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import "../sentinel3d/styles.css";

type CoreState = "dormant" | "awakening" | "restored";
type CameraMode = "walk" | "overview";

interface PrototypeController {
  setCoreState: (state: CoreState) => void;
  setCameraMode: (mode: CameraMode) => void;
  dispose: () => void;
}

const coreStates: CoreState[] = ["dormant", "awakening", "restored"];
const cameraModes: CameraMode[] = ["walk", "overview"];

export const Route = createFileRoute("/sentinel-prototype")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sentinel Core v0.5 Prototype" },
      {
        name: "description",
        content:
          "An isolated Babylon.js prototype for Sentinel Core atmosphere, 3D kit pieces, and restoration-state testing.",
      },
    ],
  }),
  component: SentinelPrototypePage,
});

function SentinelPrototypePage() {
  return (
    <ClientOnly fallback={<PrototypeFallback />}>
      <SentinelPrototypeClient />
    </ClientOnly>
  );
}

function SentinelPrototypeClient() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<PrototypeController | null>(null);
  const [coreState, setCoreState] = useState<CoreState>("dormant");
  const [cameraMode, setCameraMode] = useState<CameraMode>("walk");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    import("../sentinel3d/startSentinelPrototype").then((module) => {
      if (disposed) return;
      const controller = module.startSentinelPrototype(canvas, {
        initialState: "dormant",
        initialCamera: "walk",
        onStateChange: setCoreState,
        onCameraChange: setCameraMode,
      });
      controllerRef.current = controller;
      setReady(true);
    });

    return () => {
      disposed = true;
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  const updateState = (state: CoreState) => {
    setCoreState(state);
    controllerRef.current?.setCoreState(state);
  };

  const updateCamera = (mode: CameraMode) => {
    setCameraMode(mode);
    controllerRef.current?.setCameraMode(mode);
  };

  return (
    <main className="sentinel-prototype" aria-label="Sentinel Core 3D prototype">
      <canvas ref={canvasRef} className="sentinel-canvas" />
      <div className="sentinel-vignette" aria-hidden="true" />

      <header className="sentinel-toolbar">
        <div className="sentinel-title">
          <span>CODEX41</span>
          <b>Sentinel Core v0.5</b>
        </div>
        <Link to="/play" className="sentinel-link">
          Return to town
        </Link>
      </header>

      <aside className="sentinel-panel" aria-label="Prototype controls">
        <div className="sentinel-panel-label">Core State</div>
        <div className="sentinel-segmented" role="group" aria-label="Core state">
          {coreStates.map((state) => (
            <button
              key={state}
              type="button"
              className={state === coreState ? "active" : ""}
              aria-pressed={state === coreState}
              disabled={!ready}
              onClick={() => updateState(state)}
            >
              {state}
            </button>
          ))}
        </div>

        <div className="sentinel-panel-label">Camera</div>
        <div className="sentinel-segmented" role="group" aria-label="Camera mode">
          {cameraModes.map((mode) => (
            <button
              key={mode}
              type="button"
              className={mode === cameraMode ? "active" : ""}
              aria-pressed={mode === cameraMode}
              disabled={!ready}
              onClick={() => updateCamera(mode)}
            >
              {mode}
            </button>
          ))}
        </div>
      </aside>
    </main>
  );
}

function PrototypeFallback() {
  return (
    <main className="sentinel-prototype" aria-label="Sentinel Core 3D prototype loading">
      <div className="sentinel-vignette" aria-hidden="true" />
      <header className="sentinel-toolbar">
        <div className="sentinel-title">
          <span>CODEX41</span>
          <b>Sentinel Core v0.5</b>
        </div>
        <Link to="/play" className="sentinel-link">
          Return to town
        </Link>
      </header>
    </main>
  );
}
