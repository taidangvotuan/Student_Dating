# AGENTS.md — Mandatory UI Redesign Guidelines (`frontend/`)

> **Single Source of Truth** for all AI agents and engineers performing UI redesign, refactoring, or feature expansion inside `frontend/`. Every UI change MUST strictly follow the four rule sets below.

---

## 1. Scope & Business Logic Preservation

1. **Allowed Scope:**
   - All edits MUST stay strictly inside `frontend/`.
   - **NEVER** modify any files in `backend/` or `frontend/public/images/` (`minh.jpg`, `linh.jpg`, `an.jpg`, `nam.jpg`, `mai.jpg`).
2. **Core Business Logic Preservation:**
   - Do not break existing business logic, function signatures, schemas, or behavior in `frontend/src/services/`:
     - `models.ts`
     - `auth.ts`
     - `discovery.ts`
     - `chat.ts`
     - `storage.ts`
   - Keep the state management contract in `frontend/src/app/DemoProvider.tsx` and the storage key `STORAGE_KEY = "student-dating:demo:v1"` stable.
3. **Extension Rules for New Subsystems:**
   - New types, schemas, and mock data may only be added for the four missing subsystems:
     1. **Student Verification** (*Xác thực SV*)
     2. **Violation Reporting** (*Báo cáo vi phạm*)
     3. **Moderator** (*Kiểm duyệt viên*)
     4. **Administrator** (*Quản trị viên*)
   - Any fields added to `stateSchema` in `frontend/src/services/models.ts` **MUST be backward-compatible** (use `.optional()` or `.default(...)`) so existing `localStorage` v1 payloads continue to parse cleanly without breaking `createInitialState()` or existing unit tests.

---

## 2. CSS & Design Token Standards

1. **Vanilla CSS + CSS Variables Only:**
   - Use **pure CSS** with **CSS Custom Properties** (`--*`).
   - **NEVER** install Tailwind CSS, MUI, Ant Design, Chakra UI, or any other third-party UI/CSS framework.
   - Continue using the bundled `@fontsource/inter` and `lucide-react`.
2. **Modular CSS Structure (`src/styles/global.css` Split):**
   - `frontend/src/styles/tokens.css` — Centralized CSS custom properties mapped **1-to-1 from Figma Variables** (colors, typography, spacing, border radius, shadows/elevation, and breakpoint/layout tokens).
   - `frontend/src/styles/base.css` — Foundational rules: CSS reset, base typography, `:focus-visible`, `.skip-link`, and shared HTML element defaults.
   - **Component/page-scoped CSS files** (e.g., `Shell.css`, `ui.css`, `ProfileCard.css`, `AuthPage.css`, `DiscoveryPage.css`, `ChatPage.css`, `NotificationsPage.css`, `ProfilePage.css`, etc.).
   - Maintain a clear, deterministic import order: `tokens.css` → `base.css` → component/page stylesheets.

---

## 3. Test & Accessibility Preservation (WCAG)

1. **Native `<dialog>` Modal:**
   - Keep the native `<dialog>` element in `frontend/src/components/ui/index.tsx` (including `showModal()`, `close()`, `onCancel`, and restoring focus to the triggering element on close).
2. **Accessibility Attributes & Test Hooks:**
   - Preserve all accessibility attributes (`aria-label`, `aria-invalid`, `aria-describedby`, `aria-pressed`, `aria-current`, `aria-live`, `role`) as well as heading and button text relied upon by the test suite.
3. **WCAG AA Color Contrast:**
   - All text, icons, placeholders, state borders, `:focus-visible` outlines, `disabled` states, and error messages MUST meet **WCAG AA** contrast requirements with zero Axe violations.
4. **Cross-Viewport Compatibility:**
   - All Vitest unit tests (`frontend/src/services/*.test.ts`) and Playwright + Axe tests (`frontend/e2e/mvp.spec.ts`) MUST pass on both target viewports:
     - **Desktop:** `1440×1000`
     - **Mobile:** `390×844`

---

## 4. Mandatory Pre-Commit Verification

Before committing or handing off any changes in `frontend/`, you **MUST** run the following commands inside `frontend/` (use `npm.cmd` on Windows PowerShell if execution policy blocks `npm.ps1`) and confirm zero errors:

```sh
cd frontend
npm run build
npm test
```

- `npm run build` (`tsc -b && vite build`): Confirms zero TypeScript and Vite bundling errors.
- `npm test` (`vitest run`): Confirms all unit tests pass.
- **Recommended additional checks** when modifying layouts, components, or accessibility:
  - `npm run lint` — Verify ESLint rules.
  - `npm run test:e2e` — Run Playwright + Axe on Desktop (`1440×1000`) and Mobile (`390×844`).
- **Final Diff Check:** Run `git status` to verify that changes are strictly confined to `frontend/` and neither `backend/` nor `frontend/public/images/` was touched.
