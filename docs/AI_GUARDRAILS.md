# ProjectFlow V1.0 — AI Engineering Guardrails

This document serves as the authoritative engineering charter and guardrail system for all development on **ProjectFlow V1.0**.

---

## 1. 3-Layer Architecture

All application code must strictly adhere to a unidirectional 3-layer boundary:

1. **`src/domain`** — Pure TypeScript and Zod schemas/validators.
   - Contains core business models, domain invariants, pure permission helpers (`can()`), and validation logic.
   - **Zero Firebase imports allowed** (`firebase/*` is strictly prohibited here).
2. **`src/data`** — Sole Firestore adapter and data access layer.
   - Encapsulates all Firebase Auth and Firestore SDK operations, converters, transactions, and query builders.
   - Must initialize Firestore using **`memoryLocalCache()` only**.
3. **`src/features` & `src/app`** — UI components, pages, routing, and React hooks only.
   - Consumes `src/domain` types and invokes `src/data` repositories/services.
   - Never imports `firebase/firestore` directly to construct raw document references or mutations.

---

## 2. Forbidden Stack

Do **NOT** introduce, import, or configure any of the following technologies or patterns in ProjectFlow V1.0:

- **Backend / Server Runtime:** No Node/Express backend, `server.ts`, `api/` routes, or `firebase-admin`.
- **AI / LLM SDKs:** No `@google/genai` or generative AI integrations.
- **Serverless / Blob Storage:** No Cloud Functions or Cloud Storage.
- **Heavy State Libraries:** No Redux or TanStack Query.
- **Persistent Client Caches:** No `persistentLocalCache` or `enableIndexedDbPersistence`.

---

## 3. 11 Mandatory Security & Data Rules

1. **No Open Rules:** Never write `allow read, write: if true` in `firestore.rules`.
2. **UI Checks Are UX Only:** Client-side `can()` helpers exist strictly for UX rendering—never treat them as security enforcement.
3. **Production Isolation:** Never connect AI Studio or automated tooling directly to `projectflow-prod`.
4. **Rules Test Parity:** Every change to `firestore.rules` requires matching positive and negative security unit tests in `tests/rules/`.
5. **Deterministic Revisioning:** Always compute `currentRev + 1` explicitly from the read snapshot; never use `increment(1)` on `rev`.
6. **No Blind Merge Writes:** Never use `setDoc(..., { merge: true })`; use explicit full-document creation or targeted `updateDoc` / transaction updates with schema validation.
7. **Explicit Nulls:** Explicitly pass `null` for all optional/nullable fields rather than omitting keys or passing `undefined`.
8. **Invite Expiry Buffer:** Client-created invites must enforce a maximum expiry of **29 days** (to safely satisfy the **30-day** ceiling enforced in Firestore Security Rules).
9. **Server Ack Authority:** Treat writes as succeeded only after the server acknowledgment Promise resolves.
10. **Strict Typing & Honesty:** Zero `any` types and zero fake mocks that swallow or hide runtime/permission errors.
11. **Controlled Deployment:** Deploy Firestore Rules and Indexes exclusively via the local Firebase CLI.

---

## 4. 6-Step Vibe Coding Loop

Every task and milestone change must follow this disciplined 6-step engineering loop:

`Inspect -> Plan -> Implement -> Verify -> Explain -> Review`

1. **Inspect:** Read existing domain contracts, rules, and affected files before proposing changes.
2. **Plan:** Define minimal, layer-compliant changes within the requested scope.
3. **Implement:** Write clean, strictly typed code obeying all architectural and data guardrails.
4. **Verify:** Run static typechecks, linters, unit tests, and Firestore emulator rule tests when applicable.
5. **Explain:** Clearly summarize what changed and why it satisfies the invariants.
6. **Review:** Audit diff boundaries against `docs/AI_GUARDRAILS.md` and `CODEOWNERS` before merging.
