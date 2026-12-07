# GitHub → Vercel deployment

Deploy the entire repository to **Vercel**, not GitHub Pages. The React/Vite frontend is served from `dist/public`; `api/index.ts` exports an Express function serving the **same existing tRPC router** at `/api/trpc`. The Vercel build also bundles the unchanged backend into `dist/vercel`, resolving its TypeScript aliases without importing the socket-listening/Vite server entry. Vercel supports root `api/*.ts` functions; its standalone TypeScript runtime does not support path mappings. [1]

## Source and project settings

Save the complete source to the authorized GitHub repository. Deploy the selected repository commit to the existing Vercel project `series-calculator-students`, or import that repository into Vercel. A deployment created from a Git source does **not** by itself establish automatic deployments on future pushes. Enable an automatic repository connection separately in **Settings → Git** if desired; do not assume it is already connected. [2]

Use the repository root as Vercel's Root Directory and keep the checked-in `vercel.json` settings: framework **Other**, output `dist/public`, frozen-lockfile pnpm installation, and the combined Vite/esbuild Build Command. Do not replace the Build Command with a frontend-only Vite build. Set **Node.js Version to 22.x or a newer supported version** in **Settings → Build and Deployment**; the unchanged package file does not pin it. The backend bundle targets Node 22 and exact mathematics uses BigInt. Do not set `functions.runtime` to `nodejs22.x`: the Node major is selected by the project setting, while that field is for a runtime package. [1] [3] [4]

API and `/manus-storage` rewrites target `/api/index`; the SPA fallback explicitly excludes both namespaces. Existing static files retain Vercel's filesystem precedence, and non-API frontend deep links receive `index.html`. Unknown API endpoints return JSON 404, never the SPA. [4] [5]

## Environment variables

**Required for public deterministic mathematics: none.** No database, login, AI key, Manus platform secret, `PORT`, or `VITE_FRONTEND_FORGE_API_KEY` is needed for the supported exact compute → induction → evaluate workflow. Do not copy platform credentials into GitHub or into frontend `VITE_*` variables. Keep any explicitly authorized server secrets in Vercel Environment Variables only.

Optional features retain their original providers and behavior:

- **Authentication:** only enabled when `VITE_APP_ID`, `JWT_SECRET`, `OAUTH_SERVER_URL`, and `DATABASE_URL` are all explicitly configured. Set `VITE_OAUTH_PORTAL_URL` for frontend login and configure the OAuth application's allowed callback for the Vercel domain (`/api/oauth/callback`). The database must be provisioned with the existing schema. Otherwise public context is anonymous and the callback returns JSON 404. `OWNER_OPEN_ID` is optional for the existing owner/admin behavior.
- **AI candidate fallback:** the existing `server/_core/llm.ts` still requests `gemini-2.5-flash`; this adapter neither replaces the model nor migrates providers. Enable it only with your own explicitly authorized `BUILT_IN_FORGE_API_URL` and `BUILT_IN_FORGE_API_KEY`, after confirming the legacy payload/model is supported. Unsupported families fail closed without a key. Setting `OPENAI_API_KEY` alone does not configure this legacy helper despite its error wording.
- **Storage proxy:** only enabled with both `BUILT_IN_FORGE_API_URL` and `BUILT_IN_FORGE_API_KEY`; otherwise `/manus-storage/*` returns JSON 404. It retains the existing presigned-download proxy. Vercel request/body and execution limits still apply.

## Verify before and after deployment

Run `pnpm exec vitest run server/vercelDeployment.test.ts` and `pnpm check`, then the full test suite and production build. The focused tests build the actual backend bundle and use an ephemeral HTTP server with Node `fetch`; no external services or mock mathematics are used.

On the deployed URL, open `/` and `/404` directly. The function should appear in the deployment alongside frontend assets. Check that `/api/unknown` returns HTTP 404 with `{"error":"NOT_FOUND"}`, not HTML. To verify the same batch/SuperJSON transport as the frontend:

```sh
curl -sS 'https://YOUR-VERCEL-DOMAIN/api/trpc/series.compute?batch=1' \
  -H 'Content-Type: application/json' \
  --data '{"0":{"json":{"lower":"1","upper":"n","term":"r^2","lang":"en"}}}'
```

Expect `isValid: true`, `verification: "deterministic"`, and `simplifiedLatex` equal to `\frac{n(n+1)(2n+1)}{6}` inside the tRPC result envelope. Also verify bilingual induction using that formula. For moving bounds `n+1..2n` of `r^2`, the derived formula is `\frac{n(2n+1)(7n+1)}{6}`; evaluate `6..10` with those Part 1 bounds to get exact `G(5)=330` and visible substitution working. An interval such as `1..1` that cannot be composed from that moving-bound family must report `supported: false` and `errorMsg: "unsupported_range"`.

Live routing and optional provider compatibility must be checked on the Vercel deployment; local integration tests do not certify an external OAuth/AI/storage account or automatic Git linkage.

## References

[1]: https://vercel.com/docs/functions/runtimes/node-js "Vercel Node.js functions and TypeScript"
[2]: https://vercel.com/docs/git "Vercel Git integration"
[3]: https://vercel.com/docs/functions/runtimes/node-js/node-js-versions "Vercel supported Node.js versions"
[4]: https://vercel.com/docs/project-configuration/vercel-json "Vercel static project configuration"
[5]: https://vercel.com/docs/routing/rewrites "Vercel rewrite configuration and matching"
