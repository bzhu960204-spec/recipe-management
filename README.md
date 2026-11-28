# Kitchen Ledger

Self-hosted recipe library. Import LLM-extracted recipes, browse them by tag, scale servings for
shopping, and follow the steps in a distraction-free Cook Mode.

- `backend/` — Spring Boot 4 + Java 17 + H2 (file mode) + Flyway + JWT auth
- `frontend/` — React + Vite + TypeScript + Tailwind + shadcn/ui

## Prerequisites

Pinned to the local toolchain (no global installs required):

| Tool | Path |
| --- | --- |
| JDK 17 | `C:\Users\bob.zhu\jdk-17.0.19+10` |
| Node 24 | `C:\Users\bob.zhu\node-v24.14.1-win-x64` |
| Maven | `C:\Users\bob.zhu\apache-maven-3.9.16` |

## Running

Development — picks free ports (from 8088 / 5173) and runs both halves in one window:

```powershell
.\start-dev.cmd      # stop with .\stop-dev.cmd
```

Production — one process serves the API and the built UI on a single port:

```powershell
.\build-prod.cmd     # frontend/dist + backend/target/kitchen-ledger-*.jar
.\start-prod.cmd     # stop with .\stop-prod.cmd
```

Use the `.cmd` entry points: they run the matching `.ps1` with `-ExecutionPolicy Bypass`, so they work even
where PowerShell script execution is disabled.

Single-service alternatives:

```powershell
# backend -> http://localhost:8088
./scripts/run-backend.ps1

# frontend -> http://localhost:5173
./scripts/run-frontend.ps1
```

The first run seeds an admin account from `KL_ADMIN_USERNAME` / `KL_ADMIN_PASSWORD`
(defaults `admin` / `changeit`). Registration is closed: the admin creates all other accounts.
Set `KL_JWT_SECRET` and `KL_ADMIN_PASSWORD` before exposing a prod instance.

To reach the app from a phone on the same LAN, browse to `http://<your-lan-ip>:5173`.

## Checks

```powershell
cd backend;  mvn test                 # unit + integration tests (in-memory H2)
cd frontend; npm test                 # vitest
cd frontend; npm run lint             # ESLint
cd frontend; npm run format:check     # Prettier (npm run format to fix)
```

## Importing recipes

Paste or upload JSON on the Import page (or drop a `.json` file on the recipe list). The expected shape is
documented by the built-in **Recipe extraction** template on the Templates page — copy its prompt into your
LLM together with a transcript. In that format `notes` holds the source's tips; your own notes are kept
separately on each recipe. Files exported from this app (`"format": "kitchen-ledger/recipes"`) re-import
with personal notes intact.

## Data

Everything lives under `backend/data/`:

- `kitchenledger.mv.db` — H2 database file
- `uploads/` — uploaded recipe images
- `backups/` — automatic (daily, newest 7 kept), manual and pre-restore backups

All are git-ignored. **Settings → Backup & restore** (admin only) downloads a single `.zip` with the
database and every photo, and restores one; a safety backup is taken before each restore. Backups sit on
the same disk as the data, so download one now and then and keep it elsewhere.

Before upgrading H2 (its file format changes between major versions), download a backup first; restore it
after the upgrade if the old file will not open.

### Upgrading to Spring Boot 4 (H2 2.3 → 2.5)

The Spring Boot 4 release opens the existing database file directly and runs any pending migrations; no
export/import is needed. To be safe the first time:

1. While the old version is still running, download a backup (**Settings → Backup & restore → Download
   backup**) and keep it outside `backend/data`.
2. Stop the app (`.\stop-dev.cmd` or `.\stop-prod.cmd`) and make sure no `java.exe` from it is left running.
3. Copy the whole `backend\data` folder, e.g. to `backend\data-before-boot4`.
4. Start as usual: `.\start-prod.cmd -Rebuild`, or for development run `mvn.cmd clean` in `backend` once and
   then `.\start-dev.cmd`.

To go back: stop the app, put the copied folder back as `backend\data` and check out the commit before the
upgrade. Or, on the new version, restore the zip from step 1 via **Restore from file…**.
