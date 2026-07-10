# CODEX41 Clean v0.1

This is a cleaned copy of the CODEX41 Kotlin learning town project.

The original Desktop project was left untouched. This folder is intended as the new working version for IntelliJ and future Codex cleanup/design work.

## Run

```powershell
npm install
npm run dev
```

Then open the local Vite URL printed in the terminal.

## Useful Commands

```powershell
npm run build
npm run lint
npm run generate:questions
```

## Notes

- Runtime game code lives under `src/game` and `src/ui`.
- The playable route is `src/routes/play.tsx`.
- Generated question data lives in `src/game/data/questionBank.ts`.
- Unused shadcn/Radix UI scaffold and copied build artifacts were removed from this clean version.
