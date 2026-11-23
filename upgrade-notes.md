# Website upgrade

The upgrade preserves the bilingual HKDSE M2 derive → prove → reuse workflow.

## Calculation safety

Replace permissive numeric evaluation and prompt-only range decomposition with validated expressions, exact rational arithmetic for rational inputs, deterministic common closed forms, verification that fails closed, and checked interval identities. Part 3 must not silently use standard sum formulas or LLM-invented decompositions. Unsupported patterns receive an explicit message.

## Learning interface

A responsive dark mathematics studio with high-contrast teal/gold accents, three-stage navigation, an optional interactive site tour, and equation walkthroughs with play/pause, previous/next, restart and speed controls. Always provide full-working access and respect reduced-motion preferences.

Design reference: [Mathigon active learning](https://mathigon.org/about), visited 2026-11-23. Its small participatory sections and step-by-step guidance informed the reveal-based walkthrough. No external artwork is copied.

## Delivery checks

Add regression tests for wrong formulas, exact fractions, invalid bounds, zero denominators, symbolic interval reuse and walkthrough state. Run Vitest, TypeScript, production build and live desktop/mobile scenarios. Save a project checkpoint and push the authorized repository.

## Completed validation (2026-11-23)

Vitest: 245 passing tests across 7 files. TypeScript checking, production build and `git diff --check` passed. All ten existing UI examples use deterministic closed-form derivation. The original partial-fraction example `1/((2*r-1)*(2*r+1))` produces `n/(2n+1)`, passes exact local induction and evaluates `1..10` as `10/21` without AI.

Browser checks cover desktop and 390×844 iPhone layout, EN/繁中 switching, site-tour navigation, playback completion, input-change result invalidation, the single aligned induction chain, and automatic reuse of the moving-bound squares formula for `6..10` as `G(5)=330`. Numeric working includes substituted factor values and combined numerator/denominator before the answer. Preview rendering now uses the same pure safe expression parser as the server, preserving nested fractions and exponent grouping rather than regex rewriting.

Unsupported inputs or interval decompositions fail explicitly. A bounded decomposition search is not a mathematical impossibility proof. The legacy AI fallback remains on its existing retired model helper and can fail clearly; no model migration was made. This release is saved for project preview/publication, not a claim that the production domains have already been updated.
