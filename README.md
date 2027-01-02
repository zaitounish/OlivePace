<p align="center">
  <img src="public/olivepace.svg" width="64" height="64" alt="">
</p>

<h1 align="center">OlivePace</h1>

<p align="center"><strong>Grow at your own pace.</strong></p>

<p align="center">
  A free, open-source productivity app that connects focused work with tasks, habits, and long-term goals.
  <br>
  Install it as a PWA on your phone or desktop. Use it in English or Egyptian Arabic.
</p>

<p align="center">
  <a href="https://olivepace.vercel.app/today">Web app</a> ·
  <a href="#desktop-downloads">Desktop downloads</a> ·
  <a href="#run-locally">Try without an account</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="LICENSE">MIT license</a>
</p>

[![Today on Mac with a running timer, tasks and habits.](desktop/mac/screenshots/today.webp)](desktop/mac/screenshots/today.webp)

The current source uses the [Mac interface contributed by @iikareem](https://github.com/zaitounish/OlivePace/pull/1) across the web, Windows, Linux and macOS. These clients render the same screens, controls and Focus artwork. System fonts and window controls follow the device. On phones the sidebar moves to the bottom.

Start a timer for *Write the project introduction* on **Today**. Finish the session and OlivePace logs your focus time and checks off the linked habit, *Work on my portfolio*. The task stays open until you finish writing. Mark it complete to advance the goal, *Publish my portfolio*.

The [hosted app](https://olivepace.vercel.app/today) requires sign-in. The [local preview](#run-locally) includes an interactive sample workspace and needs no credentials.

## Desktop downloads

The downloads below predate the shared Mac interface. The [v0.2.2 prerelease](https://github.com/zaitounish/OlivePace/releases/tag/v0.2.2) lets you pick existing tasks for Today, schedule weekly, monthly or custom habits, and link categories to habits and goals. It also updates the task and time block editors and makes search menus follow your theme.

Already on 0.2.1? Open **Settings → App updates → Check and download**. For a first install or an upgrade from 0.2.0 or earlier, choose an x64 package below. On a Mac with Apple silicon, choose the Mac installer and [set it up](desktop/mac/README.md#install-it).

[Windows installer](https://github.com/zaitounish/OlivePace/releases/download/v0.2.2/OlivePace-0.2.2-win-x64.exe) · [Linux AppImage](https://github.com/zaitounish/OlivePace/releases/download/v0.2.2/OlivePace-0.2.2-linux-x64.AppImage) · [Debian package](https://github.com/zaitounish/OlivePace/releases/download/v0.2.2/OlivePace-0.2.2-linux-x64.deb) · [SHA-256 checksums](https://github.com/zaitounish/OlivePace/releases/download/v0.2.2/SHA256SUMS.txt) · [Mac installer](https://github.com/iikareem/OlivePace/releases/download/mac-v0.2.2/OlivePace-0.2.2-mac-arm64.dmg) · [Mac checksums](https://github.com/iikareem/OlivePace/releases/download/mac-v0.2.2/SHA256SUMS.txt)

The packages are unsigned at the operating system level. The updater checks a signed release manifest and verifies the downloaded file before installation. Native upgrade behavior and live desktop-to-web sync still need end-to-end testing.

### OlivePace for Mac

[![The native Mac app on Today, with the running timer, tasks and habits.](desktop/mac/screenshots/today.webp)](desktop/mac)

A separate [Mac app](desktop/mac) uses the same account, data and sync, with its own Mac screens. It adds a menu bar timer and panel, quick adding in plain words, a floating timer, focus backgrounds, and shortcuts that work from any app. It needs macOS 14 or later. The installer has no server inside. On first start it asks for the URL and publishable key of your own Supabase project. It does not update itself yet.

## What you can do

| Area | Capabilities |
| --- | --- |
| **Focus** | Choose Pomodoro, Stopwatch, or Flowtime. Set a daily target, see the estimated finish time, and pause or switch tasks without losing recorded time. |
| **Plan** | Pin existing tasks to Today without changing due dates. Search tasks and categories, use date and priority shortcuts, or schedule a time block with a preset duration or custom end time. |
| **Build habits** | Set weekly, monthly or custom targets. Choose weekdays, take rest days, and check in manually or through focus on linked tasks or categories. |
| **Reach goals** | Link tasks, categories or both. Add optional milestones, such as finishing a first draft, to track progress through checkpoints you mark complete. |
| **Review your time** | Compare time, sessions, and task completions in bars, a donut, or a sortable table. Open the records behind a result and write weekly and monthly reflections. |
| **Grow a garden** | Earn optional rewards, unlock cosmetic items, and watch a companion react to focus, breaks, and achievements. Every productivity feature works with rewards off. |

## Screenshots

These Mac references show the shared interface using sample data.

| Focus | Habits in dark mode |
| :---: | :---: |
| [![Focus in the morning grove.](desktop/mac/screenshots/focus.webp)](desktop/mac/screenshots/focus.webp) | [![Week of habit check-ins.](desktop/mac/screenshots/habits-dark.webp)](desktop/mac/screenshots/habits-dark.webp) |

<details>
<summary>Earlier web interface and desktop v0.2.2</summary>

These older examples use synthetic data from the development preview.

| Planning the day | Reviewing a month |
| :---: | :---: |
| [![Plan in light mode with a prioritized task list, calendar blocks, and quick capture.](docs/screenshots/plan.png)](docs/screenshots/plan.png) | [![Monthly Insights showing a daily heatmap, hourly chart, activity breakdown, and habit check-ins.](docs/screenshots/insights.png)](docs/screenshots/insights.png) |

| Flowtime | Egyptian Arabic | Garden |
| :---: | :---: | :---: |
| [![A running Flowtime session on a phone with a soft morning grove background.](docs/screenshots/focus-mobile.png)](docs/screenshots/focus-mobile.png) | [![Today in Egyptian Arabic with right-to-left navigation and a running Pomodoro.](docs/screenshots/today-ar.png)](docs/screenshots/today-ar.png) | [![The optional olive grove, level progress, and companion on mobile.](docs/screenshots/garden-mobile.png)](docs/screenshots/garden-mobile.png) |

</details>

## Focus and appearance

- **Floating timer.** Open Minimal, Compact, or Expanded from Today or Focus. Document Picture-in-Picture keeps the timer above other windows in supported browsers. Other browsers show a movable panel inside the app. On the web, Windows and Linux, select the digits to change size or use the timer controls. Closing it leaves the session running.
- **Personalization.** Choose from nine free palettes, including OlivePace Classic, and Light, Dark, or System appearance. Switch between circular, digital, minimal, and progress-bar timers. Arrange desktop and mobile widgets independently or restore the default layout in Settings.
- **Sound and notifications.** Preview six offline sounds or choose Silent separately for focus, short breaks, and long breaks. Set the volume, mute audio, or opt into ticking and ambient sound. Notification permission is separate from audio.

<details>
<summary>How alert delivery works</summary>

Select **Use this device** in Settings to receive alerts there from the next phase. The chosen installation can play audio offline while the app runs. Other devices stay quiet if it disconnects. A browser gesture may be required to unlock sound. Background throttling, sleep, suspension, OS settings, and closing the app can prevent alerts. OlivePace skips stale cues when you return.

</details>

## From Plan to Insights

In **Plan**, create a category before adding any tasks, or enter a new category name while editing a task. Set a color and icon, then drag items or use the move buttons to change their order. **Select tasks** moves several items at once. Unassigned work stays in **Uncategorized**. When removing a category, choose a destination or archive the category with its tasks. The status filter lets you recover archived and removed tasks.

In **Insights**, choose a period from today through this year, or enter a custom date range. Filter by one or more categories, then open a category, a task, and its matching sessions. Switching charts keeps the current filters. OlivePace remembers the grouping and chart style.

If you spend 60 minutes on a task in Personal Development and then move it to Work for 30 minutes, the report keeps **60 minutes in Personal Development and 30 in Work**. Renaming a category updates its label throughout the history. Editing a recorded interval explicitly can change its attribution.

The session chart counts each session once under its longest matching contribution, using the earliest interval to break ties. The table also shows every session that touched each row. Activity reports omit task completions because activities are recorded on sessions. Open task counts reflect the present. Calendar filters use the viewing device’s local time.

## Sync across web and desktop

Sign in to the same account on each device. Start a timer on the web, pause it on desktop, and resume from either one. Both clients use the same session ID, active intervals and focus history. They also share tasks, habits, goals, dashboard layouts, themes, language, sounds and the selected floating timer mode.

Moving or closing a window, granting notification permission, setting OS shortcuts and launching at startup remain local to each device. Choose one alerting device in Settings.

When reconnecting, wait for **Synced** before switching devices. Independent settings and Plan edits can merge automatically. If changes conflict, compare the drafts and download either version before choosing one. Keep local data intact while changes are pending.

### Automatic updates

Open **Settings → App updates** to see the installed version or check manually. Updates leave your timer and account data in place.

- **Web and installed PWA** — The app checks for a new deployment while open, on reconnect, and when you return. It waits for all open tabs to be idle and synced. Running timers, paused sessions, breaks, and unsaved forms delay the refresh. If you still have an older version open, wait for **Synced**, close every OlivePace tab and installed web app window, then reopen the app online.
- **Windows and Linux AppImage** — Official builds from 0.2.1 onward check GitHub at startup and hourly. They download verified updates and apply them when you quit after your timer ends and your work syncs. If you use the system tray, choose **Quit**. Open the app again to use the new version. Keep the original AppImage filename or use `OlivePace.AppImage`.
- **Debian and Ubuntu** — The app downloads the verified package. Choose **Show package** in Settings, quit OlivePace, then open the file in the system installer to approve the upgrade.
- **Preferences** — Automatic desktop updates are enabled by default. You can disable them on each device. Prerelease builds receive newer prereleases and stable versions. Stable builds only follow stable releases. Update checks contact GitHub without sending your OlivePace credentials or workspace records.

**Self-hosting** — Independent desktop builds have official updates disabled. Back up your database, review the Supabase dry run, and apply the [category migration](supabase/migrations/20261229203738_managed_categories.sql) when upgrading from a release older than 0.2.0. This branch also requires the [planning migration](supabase/migrations/20261231083400_planning_editors.sql). Apply it before upgrading clients. Pending edits stay on the device until the new sync endpoints are available.

## Architecture

OlivePace uses **Next.js App Router, React, strict TypeScript and shared CSS**. Supabase provides authentication, PostgreSQL, and Realtime. Serwist manages the PWA service worker.

| Engineering decision | How it works |
| --- | --- |
| [One clock across views](src/features/focus) | The timer derives elapsed time from timestamps and active intervals. The dashboard, Focus view, and floating window share that state. Stale controls cannot finish a newer session. |
| [Offline editing and recovery](src/features/sync) | IndexedDB stores an account-scoped cache and pending operations. Revision checks and operation IDs protect retries. Conflicting edits can be reviewed before choosing a version. |
| [Account isolation](supabase/migrations) | Server-side session checks protect the private workspace. PostgreSQL row-level security and ownership checks restrict access to account data. |
| [Shared interface](desktop/mac) | The sign-in form, navigation, eight workspace pages, sheets and timer use the same React components. The web and desktop builds load the same styles and artwork from [public](public). [Portable styles](src/app/portable.css) handle narrow screens and menus outside macOS. |
| [Shared desktop client](desktop) | Tauri 2 and the Electron packaging fallback reuse the React workspace and timer. A local client entry keeps the web app’s server-side authentication intact. |

**Project status.** The web app is in active development. Browser and database tests cover local workflows. Live multi-device sync, end-to-end sign-in, and native installer acceptance are still being verified.

## Run locally

Use **Node.js 24** ([pinned version](.nvmrc)) and **npm 11**. From a checkout of the repository, run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open **[localhost preview](http://127.0.0.1:3000/preview)**. Start a timer, move a task into the focus queue, or change the palette in Settings. Sample data stays in this browser under `olivepace:preview:v1`. Production builds disable `/preview`.

## Account setup

The private `/today` workspace requires a verified account. Without configuration, sign-in actions stay disabled. The development preview never supplies a private workspace identity.

<details>
<summary>Configure Supabase and test the installable build</summary>

1. Create an isolated project on the Supabase Free plan. Review the [migrations](supabase/migrations) in numeric order, back up the target, and inspect the Supabase CLI dry run before applying changes. The local database tests rehearse rollback and reapplication.
2. Copy `.env.example` to `.env.local` and set only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Restart the server after changes. Keep service-role keys, OAuth secrets, and mail credentials out of the client.
3. Configure email OTP with six-digit codes, expiry, resend limits, and a verified sender. Enable Google with the Supabase callback and allow the exact web redirect, such as `http://127.0.0.1:3000/auth/callback`. Use the same hostname throughout the flow. Verify both methods reach one confirmed account.
4. For a production-mode PWA test, run `npm run build` followed by `npm start -- --hostname 127.0.0.1 --port 3100`. Use the matching callback for port 3100. Service workers run in production builds. After an online sign-in, the last verified account can reopen offline on that device. Close all tabs to activate a waiting update.

</details>

<details>
<summary>Build the desktop app</summary>

The desktop client requires a real account. Supply the two public Supabase settings at build time or on first launch. For Google sign-in, add `http://127.0.0.1:*/auth/callback/*` to the Supabase redirect allowlist. The system browser returns to a temporary loopback listener with a random port and path.

After the root `npm ci`, install the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. For Windows, run

```sh
npm ci --prefix desktop
npm --prefix desktop run check
npm --prefix desktop run assets
npm --prefix desktop run tauri -- --bundles nsis,msi
```

On Linux use `--bundles appimage,deb`. For the native macOS menu bar and windows, follow the [Mac build instructions](desktop/mac/README.md#build-it). Tauri writes to `src-tauri/target/release/bundle/`. The [Electron fallback](desktop/electron) has separate dependencies. Run `npm ci --prefix desktop/electron` followed by `npm --prefix desktop/electron run package:win` or `package:linux` on the target platform. Local builds are unsigned and may trigger operating system warnings.

</details>

## Data and privacy

The service worker caches the public shell and assets. Private workspace data and pending edits stay in an IndexedDB cache scoped to the project and account. Sign-out clears that account’s device cache. Save a backup before resolving conflicts or signing out with pending edits.

CSV exports include a row for each focus interval, its task and category IDs, and UTC timestamps. Version 2 JSON backups preserve empty categories, task links, history, and view preferences. Version 1 backups still import. OlivePace upgrades each historical interval from its own recorded label. For older dated completions, the category available at upgrade is the only recorded assignment.

Finish any active timer before restoring. Review the backup and confirm replacement. A change on another device invalidates an open preview. A timer included in a backup returns paused. Exports exclude credentials but can contain personal information. Account deletion removes the Auth user and associated database records. Files you previously downloaded remain on your device.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Vitest covers the timer, workspace logic, synchronization, and disposable PostgreSQL tests. Run `python scripts/finish_setup.py` for the [resumable setup checks](scripts/finish_setup.py). The runner starts local servers as needed and requires separate approvals for migrations and live test writes. Device and release checks remain marked `BLOCKED` in a fresh clone until manually verified.

<details>
<summary>Browser tests, accessibility, and screenshot generation</summary>

Use Python 3.12, Selenium, and headless Chrome. Keep the development server running. In a second terminal, create a virtual environment with `python -m venv .venv`. Activate it with `.\.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS and Linux.

```sh
python -m pip install -r tests/e2e/requirements.txt
npm run test:shared-ui
```

The shared UI tests default to port 3000. Set `OLIVEPACE_PORT` when using another local port.

| Command | Check |
| --- | --- |
| `npm run test:shared-ui` | Exercise sign-in, both languages, responsive layouts, menus, scheduling, linked categories and the floating timer. |
| `python tests/e2e/shared_reference.py` | Compare the preview against the Mac sample at 1180 × 760. Generate the fixture first with `npm --prefix desktop/mac run assets -- --ui-only`. |
| `python tests/e2e/shared_desktop.py` | Check both local renderers with a signed-out test bridge. Build assets first with `npm --prefix desktop run assets` and `npm --prefix desktop/electron run assets`. |
| `python tests/e2e/shared_production.py` | After `npm run build`, verify route protection, the offline shell and all cached scenes using a temporary local server. |

The browser journeys below document the earlier interface. Their selectors and screenshots belong to that version.

| Command | Check |
| --- | --- |
| `npm run test:e2e` | Run the local preview smoke test with Python Selenium and headless Chrome |
| `npm run test:workspace` | Exercise linked tasks, timers, habits, goals, scheduling, reviews, two-tab conflicts, preferences and restore |
| `npm run test:categories` | Check category management, timed moves, drill-down, Arabic layouts, stale restores, and offline IndexedDB recovery |
| `npm run test:editors` | Check searchable pickers, pins, block scheduling, habit periods, category links, milestones and bilingual accessibility across desktop and phone layouts |
| `npm run test:layout` | Check English, Arabic, RTL, light and dark modes, widths and keyboard navigation |
| `python tests/e2e/identity.py` | Measure Classic, custom layouts, timer colors and the shared banner in both directions |
| `python tests/e2e/personalization.py` | Exercise appearance, offline sound, tab ownership, native browser PiP and fallback. Pass a case name for a targeted check |
| `python tests/e2e/alert_devices.py` | Test phase sounds, local consent and alert selection across two Chrome profiles with synthetic snapshot transfer |
| `python tests/e2e/accessibility.py` | Run local axe checks on the English and Egyptian Arabic workspaces |
| `python tests/e2e/reflow.py` | Check empty and long tasks, keyboard focus and 2× reflow |
| `npm run test:pwa` | After a build, check route guards, Chrome installability, waiting worker activation, throttled startup and offline fallback |
| `python -m unittest discover -s tests/setup` | Check offline setup and approval safeguards |
| `python tests/e2e/readme_screenshots.py` | Regenerate the six gallery screenshots in a fresh preview with synthetic data |
| `npm audit` | Check the npm dependency tree for known advisories |

Set `OLIVEPACE_PORT` if the development server uses another port. For a single journey, run `npm run test:workspace -- portfolio`. The database tests use synthetic users in memory and need no Supabase credentials.

</details>

## Open source and license

OlivePace is an open-source project by [@zaitounish](https://github.com/zaitounish). The source code is licensed under the **[MIT License](LICENSE)**.

Copyright © 2026 OlivePace contributors.

<details>
<summary>Design credits and third-party notices</summary>

The OlivePace mark is an original SVG. The two grove illustrations were generated for the project and stored locally as WebP assets. The [UI components](src/components/ui) adapt [shadcn/ui](https://ui.shadcn.com/) patterns and use [Lucide](https://lucide.dev/) icons. The [Google mark](https://www.gstatic.com/images/branding/product/2x/googleg_48dp.png) identifies Google sign-in under [Google’s branding guidelines](https://developers.google.com/identity/branding-guidelines). Third-party code and assets retain their respective terms. See the [third-party notices](public/third-party-notices.txt).

</details>
