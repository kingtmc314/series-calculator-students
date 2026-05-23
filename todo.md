# Series Calculator — Project TODO

## Core Features
- [x] Part 1: Closed-form derivation via LLM backend (tRPC series.compute)
- [x] Part 2: Mathematical induction proof via LLM backend (tRPC series.induction)
- [x] Part 3: Numeric evaluation via LLM backend (tRPC series.evaluate)
- [x] Bilingual support (EN/ZH) passed through to LLM prompts
- [x] Dark Academic / Chalkboard design theme
- [x] KaTeX rendering for all LaTeX output
- [x] Formula reference panel
- [x] Example series quick-fill buttons
- [x] Copy term from Part 1 to Part 3
- [x] Responsive mobile-first layout

## Backend / Infrastructure
- [x] tRPC server with seriesRouter (compute, induction, evaluate)
- [x] LLM integration via invokeLLM helper
- [x] TypeScript type safety for LLM response content
- [x] Vitest tests for series.compute and series.evaluate

## Bug Fixes
- [x] Fix fractions and index expressions (e.g. 1/(r*(r+1)), 2^r) — now handled by LLM (no mathjs limitations)
- [x] Fix __dirname not defined in vite.config.ts (ES module scope)
- [x] Install missing tRPC/tanstack packages
- [x] Fix LLM response content type (string | array union)

## Pending
- [ ] GitHub Pages / Vercel deployment update (push new code)
