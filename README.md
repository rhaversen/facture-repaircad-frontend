# facture-repaircad-frontend

RepairCAD: a Next.js app that takes a user from a broken object to a printable replacement part. It has no backend of its own; it drives the Facture flow server and Forge, and signs in with the shared Facture session cookie (without a session the user is sent to the Facture sign-in page).

## The flow

1. **Intake** (`features/intake/`): the user describes the repair and adds annotated photos. Submitting creates a run of the flow pipeline **RepairCAD2.0** and sends the intake as its first turn.
2. **Planning** (`features/planning/`): the flow conversation, embedded as an iframe from `NEXT_PUBLIC_FLOW_EMBED_BASE`, asks questions until the pipeline writes its handoffs `forge_handoff_1..3`.
3. **Designs** (`features/design/DesignStage.tsx`): one Forge design per handoff, so up to 3, each started with its handoff and the reference photos the pipeline chose (`forge_reference_photos`).
4. **Pick** (`Picker.tsx`): the designs side by side, live while Forge builds them.
5. **Calibrate and refine** (`Workspace.tsx`, `CalibrationPanel.tsx`): parameter sliders rebuild the model on Forge, and a per-design **AfterForge2.0** flow run turns chat into Forge instructions.
6. **Final**: the AfterForge run writes the repair guidance (a Markdown download), and the model downloads as STL, exported in the browser (`lib/exportModel.ts`).

The open run id and each run's design ids live in `localStorage` (`lib/store.ts`); everything else is server state.

## Environment

All four variables are `NEXT_PUBLIC_*`, inlined at build time, and required (`lib/env.ts` throws when one is missing):

| Variable | What |
|---|---|
| `NEXT_PUBLIC_FLOW_API_BASE` | flow server API (also the session check and logout) |
| `NEXT_PUBLIC_FLOW_EMBED_BASE` | flow chat embed page (the planning and refinement iframes) |
| `NEXT_PUBLIC_FORGE_BASE` | Forge API |
| `NEXT_PUBLIC_AUTH_BASE` | Facture sign-in page |

`.env.production` is committed for the CI build. `.env.development` is ignored by git: create it with the same four variables pointing at your local services. The chat models are not env vars; they are set per environment in `lib/config.ts`.

## Development

```bash
npm ci
npm run dev    # http://localhost:3006
npm test       # vitest
npm run lint
```
