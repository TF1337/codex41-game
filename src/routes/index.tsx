import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Landing,
});

function Landing() {
  return (
    <div
      className="flex min-h-screen items-center justify-center px-6"
      style={{
        background:
          "radial-gradient(1200px 600px at 50% 20%, #12141c 0%, #07080c 60%, #05060a 100%)",
        color: "#f0e6d2",
      }}
    >
      <div className="max-w-2xl text-center">
        <div
          className="mb-4 text-xs tracking-[0.4em]"
          style={{ color: "#e8c06a" }}
        >
          // A KOTLIN LEARNING TOWN
        </div>
        <h1
          className="text-6xl font-black tracking-tight sm:text-7xl"
          style={{ color: "#fff2d8", letterSpacing: "0.02em" }}
        >
          CODEX41
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed" style={{ color: "#c9c2b0" }}>
          A small fantasy-cyberpunk town where every keeper teaches real code.
          The Academy holds the basics, the Forge times your functions, the Lab
          brews objects, the Clocktower suspends time — and the Sentinel Core
          waits for those who clear them all.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/play"
            className="inline-flex items-center rounded-md px-6 py-3 text-sm font-semibold uppercase tracking-widest transition-transform hover:scale-[1.02]"
            style={{
              background: "linear-gradient(90deg, #e8c06a, #f0a03c)",
              color: "#0a0a10",
              boxShadow: "0 8px 30px rgba(232, 192, 106, 0.25)",
            }}
          >
            Enter the town
          </Link>
        </div>
        <div className="mt-6 text-[11px] tracking-[0.25em]" style={{ color: "#7a7566" }}>
          WASD / ARROWS · E TO ENTER · WRONG ANSWERS COST SPARKS
        </div>
      </div>
    </div>
  );
}
