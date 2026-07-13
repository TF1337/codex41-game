import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import "../styles/codex41.css";

export const Route = createFileRoute("/play")({
  head: () => ({
    meta: [
      { title: "CODEX41 — A Kotlin Learning Town" },
      {
        name: "description",
        content:
          "Explore a fantasy-cyberpunk town and learn Kotlin & Jetpack Compose one trial at a time.",
      },
      { property: "og:title", content: "CODEX41 — A Kotlin Learning Town" },
      {
        property: "og:description",
        content:
          "Six districts, five trials, one ledger. A browser game that teaches Kotlin and Compose.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlayPage,
});

function PlayPage() {
  useEffect(() => {
    let dispose: (() => void) | undefined;
    let cancelled = false;
    import("../game/bootstrap").then((m) => {
      if (cancelled) return;
      dispose = m.startCodex41();
    });
    return () => {
      cancelled = true;
      if (dispose) dispose();
    };
  }, []);

  return (
    <main id="app" aria-label="CODEX41 Kotlin learning game">
      <section id="game-shell" aria-label="Explorable town">
        <div id="game-container"></div>
        <div id="vignette" aria-hidden="true"></div>
      </section>

      <header className="hud-top" aria-label="Game navigation">
        <div className="brand">
          <b>CODEX41</b>
          <span>// a Kotlin learning town</span>
        </div>
        <div className="objective-hud" id="objectiveHud" aria-live="polite">
          <span>Sentinel Core</span>
          <b>0/5 restored</b>
        </div>
        <nav className="hud-buttons" aria-label="Quick actions">
          <div className="ember-hud" id="emberHud" aria-label="Total embers">
            🔥 <b>0</b>
          </div>
          <button className="chipbtn" id="btnClassic" type="button">
            How to play
          </button>
          <button className="chipbtn" id="btnMenu" type="button">
            ☰ Menu
          </button>
        </nav>
      </header>

      <div className="hint" id="hint">
        WASD / ARROWS — MOVE · E — ENTER · C — CODEX · M — MENU
      </div>

      <button
        id="enterBtn"
        className="enter-btn"
        type="button"
        aria-label="Enter selected building"
      >
        <span className="enter-key">E</span>
        <span className="enter-text" id="enterTxt">
          ENTER
        </span>
      </button>

      <section className="overlay hidden" id="menuOv" aria-label="District menu">
        <div className="menu-card" role="dialog" aria-modal="true" aria-label="Trials of the town">
          <div className="sec-label">// Trials of the town</div>
          <div id="menuRows"></div>
          <hr className="m-div" />
          <div className="m-foot">
            <button className="chipbtn" id="menuClassic" type="button">
              How to play
            </button>
            <button className="chipbtn" id="menuClose" type="button">
              Walk the town
            </button>
          </div>
        </div>
      </section>

      <section className="overlay hidden" id="loadOv" aria-label="Entering district">
        <div className="load-box">
          <div className="load-num" id="loadNum">
            // 00
          </div>
          <h2 id="loadName">Loading</h2>
          <p className="load-flavor" id="loadFlavor">
            Opening the door…
          </p>
          <div className="load-bar" aria-hidden="true">
            <div className="load-fill" id="loadFill"></div>
          </div>
          <div className="load-skip">click to skip</div>
        </div>
      </section>

      <section className="overlay hidden" id="panelOv" aria-label="Trial panel">
        <article className="panel" role="dialog" aria-modal="true" aria-label="Trial content">
          <button className="close" id="panelClose" type="button" aria-label="Close panel">
            ×
          </button>
          <div id="panelContent"></div>
        </article>
      </section>

      <section className="overlay" id="introOv" aria-label="Intro screen">
        <div className="intro-box">
          <h1>CODEX41</h1>
          <div className="intro-role">
            Learn Kotlin & Jetpack Compose · one trial at a time
          </div>
          <p>
            Five keepers rule the wilds around the Sentinel Core. The Archivist waits in the ash,
            the Flame-Bearer in a labyrinth of burning pillars, the Alchemist in a crooked hollow,
            the Lightning-Bearer beneath a storm-charged pyramid — and something with red eyes
            watches from the Darkwood.
          </p>
          <div className="intro-btns">
            <button className="btn-primary" id="introEnter" type="button">
              Enter the town
            </button>
            <button className="btn-ghost" id="introClassic" type="button">
              New here? How to play
            </button>
          </div>
          <div className="intro-controls" id="introControls">
            WASD / Arrows to walk · E to enter buildings · Wrong answers cost sparks
          </div>
        </div>
      </section>
    </main>
  );
}
