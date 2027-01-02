<p align="center">
  <img src="public/olivepace.svg" width="64" height="64" alt="">
</p>

<h1 align="center">OlivePace | Pomodoro Timer and Task Planner</h1>

<p align="center">
  OlivePace is a free, open-source productivity app in English and Egyptian Arabic that combines a focus timer (Pomodoro, Stopwatch, and Flowtime) with a task planner, habit tracker, and goal tracker across the web (PWA), Windows, macOS, and Linux.
</p>

<p align="center"><strong>Grow at your own pace.</strong></p>

<p align="center">
  <a href="https://olivepace.vercel.app/today"><strong>Open OlivePace</strong></a> ·
  <a href="#desktop-downloads">Downloads</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#run-locally">Try without an account</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="LICENSE">MIT license</a>
</p>

[![Today on Mac with a running Pomodoro, a daily focus target, four tasks, and three habit cards](desktop/mac/screenshots/today.webp)](desktop/mac/screenshots/today.webp)

*Today on macOS. Start a focus session beside your task list and see how close you are to your daily target.*

## Plan your day and track progress

Pin *Write the project introduction* to **Today** and start a Pomodoro. Finishing the session logs your time and checks you in for the linked habit, *Work on my portfolio*. The task stays open until you finish writing.

| What you want to do | Where to start |
| --- | --- |
| Make time for a task without changing its due date | [Pin it to Today or block time in Plan](#task-planner-pinning-and-time-blocking) |
| Work in timed rounds or count up without a deadline | [Choose a focus timer](#focus-timer-for-pomodoro-stopwatch-and-flowtime) |
| Build a routine around a changing schedule | [Set a habit target](#habit-tracker-with-weekly-monthly-and-custom-targets) |
| Track a project across several tasks | [Link a category or add milestones](#goals-and-milestones) |
| Find out where your time went | [Review focus sessions and trends](#focus-insights-and-reviews) |
| Continue on another device | [Sync the web, PWA, and desktop apps](#offline-first-sync-for-the-web-pwa-and-desktop-apps) |

## Desktop downloads

**Windows and Linux** packages come from the [v0.2.4 prerelease](https://github.com/zaitounish/OlivePace/releases/tag/v0.2.4), which moves the Windows app from Electron to Tauri. The Windows installer is now about 9 MB instead of 157 MB.

| Platform | Open or install | Verification |
| --- | --- | --- |
| Web | [Open OlivePace](https://olivepace.vercel.app/today) and sign in | No download |
| Phone or desktop PWA | Open the web app and choose **Install** or **Add to Home Screen** in a supported browser | Browser-managed updates |
| Windows x64 | [Installer (.exe)](https://github.com/zaitounish/OlivePace/releases/download/v0.2.4/OlivePace-0.2.4-win-x64.exe) | [SHA-256](https://github.com/zaitounish/OlivePace/releases/download/v0.2.4/SHA256SUMS.txt) |
| Linux x64 | [AppImage](https://github.com/zaitounish/OlivePace/releases/download/v0.2.4/OlivePace-0.2.4-linux-x64.AppImage) · [Debian / Ubuntu (.deb)](https://github.com/zaitounish/OlivePace/releases/download/v0.2.4/OlivePace-0.2.4-linux-x64.deb) | [SHA-256](https://github.com/zaitounish/OlivePace/releases/download/v0.2.4/SHA256SUMS.txt) |
| macOS 14+ on Apple silicon | [Mac installer (.dmg)](https://github.com/iikareem/OlivePace/releases/download/mac-v0.2.2/OlivePace-0.2.2-mac-arm64.dmg) | [Mac SHA-256](https://github.com/iikareem/OlivePace/releases/download/mac-v0.2.2/SHA256SUMS.txt) |

- **Windows and Linux** packages are unsigned at the operating system level. Their updater verifies a signed release manifest and the downloaded file.
- **The [Mac build](desktop/mac/README.md)** from [@iikareem](https://github.com/iikareem) requires your own Supabase project and manual updates. It lacks an Apple Developer ID signature and Apple notarization. Follow the [Mac installation guide](desktop/mac/README.md#install-it) before signing in.

<details>
<summary>Updating an existing installation</summary>

- **Windows and Linux** users on 0.2.1 or later can open **Settings → App updates → Check and download**. For 0.2.0 or earlier, install the matching package above.
- **Windows and AppImage** apply verified updates when you quit after finishing your timer and syncing. Choose **Quit** from the tray, then reopen OlivePace. Keep the original AppImage filename or use `OlivePace.AppImage`.
- **Windows users moving from 0.2.3 or earlier** need to sign in again once after the update. Wait for **Synced** before quitting the old version.
- **Debian and Ubuntu** users can choose **Show package**, quit OlivePace, and open the downloaded file in the system installer.
- **Web and PWA** updates wait for all tabs to be idle and synced. If an older version stays open, save drafts, finish the session, wait for **Synced**, then close all OlivePace tabs and app windows and reopen online.

</details>

## Screenshots

The web, Windows, Linux, and macOS clients in this repository share the [Mac interface](https://github.com/zaitounish/OlivePace/pull/1). These images use sample data from the Mac app and the local web preview. Select any image to see it at full size.

### Task planner, pinning, and time blocking

Capture an idea in **Plan**, turn it into a task, and give it a category. Pin it to **Today** to keep it in view, or reserve a calendar block with a preset duration or a custom end time.

### Focus timer for Pomodoro, Stopwatch, and Flowtime

| Timer | How it works | Breaks |
| --- | --- | --- |
| **Pomodoro** | Count down a focus round of your chosen length. | Choose short and long breaks between rounds. |
| **Stopwatch** | Count up until you finish. | No scheduled break. |
| **Flowtime** | Work until you reach a natural stopping point. | Get an optional break suggestion based on active time. |

Start with or without a task. Pause, resume, or switch tasks without losing recorded time. On desktop, use the floating timer, system tray, or Mac menu bar to stay in control while another app is open.

| Plan a morning writing block | Focus on the next task |
| :---: | :---: |
| [![Task planner with six tasks, a captured idea, and two calendar blocks](docs/screenshots/plan.webp)](docs/screenshots/plan.webp) | [![Pomodoro timer on macOS with a task queue over the morning grove](desktop/mac/screenshots/focus.webp)](desktop/mac/screenshots/focus.webp) |

<details>
<summary>Floating timer and alerts</summary>

Open the floating timer from Today or Focus. Supported browsers use Document Picture-in-Picture to keep it above other windows. Other browsers show a movable panel inside OlivePace. Closing the panel leaves the timer running.

In **Settings → Sounds**, preview cues for focus and breaks, choose Silent, or select one device to play alerts. Notification permission is separate. Sleep, background restrictions, and closing the app can prevent delivery.

</details>

### Habit tracker with weekly, monthly, and custom targets

Set a target such as working on your portfolio three days a week. Choose weekdays or leave the schedule flexible, mark rest days, and check in manually or by focusing on linked tasks and categories.

### Goals and milestones

Link a goal to individual tasks or an entire category, including future tasks. With milestones, each checkpoint counts equally toward progress. Without milestones, OlivePace counts completed linked tasks.

| Check off habits and plan rest days | Compare goals and upcoming deadlines |
| :---: | :---: |
| [![Weekly habit tracker showing manual check-ins, focus sessions, and rest days](desktop/mac/screenshots/habits-dark.webp)](desktop/mac/screenshots/habits-dark.webp) | [![Three goals with progress rings, deadlines, and milestones](docs/screenshots/goals.webp)](docs/screenshots/goals.webp) |

### Focus insights and reviews

Compare focus time by task, category, or activity. Open a chart to inspect its sessions, then use the weekly or monthly review to record what worked and choose a next step.

| Link the Portfolio category to a goal | Review the week by day, hour, and category |
| :---: | :---: |
| [![Portfolio goal editor with a linked task, the Portfolio category, and three milestones](docs/screenshots/goal-links.webp)](docs/screenshots/goal-links.webp) | [![Insights with daily and hourly focus charts, a category breakdown, and a weekly reflection](docs/screenshots/insights.webp)](docs/screenshots/insights.webp) |

<details>
<summary>How OlivePace counts focus time</summary>

If you spend 60 minutes on a task in Learning, move it to Work, and spend another 30 minutes on it, Insights shows **60 minutes in Learning and 30 in Work**. Renaming a category updates its label across history. Editing an interval can change which category gets credit.

The session chart counts each session once under the longest matching contribution. The earliest interval breaks ties. The table also shows every session that touched each row. Date filters use the viewing device’s local time.

</details>

### Optional Garden and appearance settings

Grow an olive grove with Oli and unlock new pots, or turn off rewards in **Settings → General**. Choose from nine palettes in **Settings → Appearance** and switch between System, Light, and Dark.

| Visit Oli and view achievements | Customize the Today dashboard |
| :---: | :---: |
| [![Oli in the olive grove with pots, achievements, and a daily challenge](docs/screenshots/garden.webp)](docs/screenshots/garden.webp) | [![Appearance settings with System, Light, Dark, nine color palettes, and separate desktop and phone layouts](docs/screenshots/appearance.webp)](docs/screenshots/appearance.webp) |

### English and Egyptian Arabic RTL support

Choose **العربية** on the sign-in screen or switch languages in **Settings → General → Language**. In Egyptian Arabic, navigation moves to the right and the dashboard follows a right-to-left (RTL) layout.

| Today in Egyptian Arabic | Mac menu bar and floating timer sizes |
| :---: | :---: |
| [![Right-to-left Today dashboard in Egyptian Arabic with a running timer and habit cards](docs/screenshots/today-ar.webp)](docs/screenshots/today-ar.webp) | [![Three Mac menu bar panels and the minimal, compact, and expanded floating timers](desktop/mac/screenshots/menu-bar.webp)](desktop/mac/screenshots/menu-bar.webp) |

### Mobile layout for phones

Navigation moves to the bottom on a phone. Arrange widgets on **Today** separately for your phone and desktop.

| Today | Focus | Garden |
| :---: | :---: | :---: |
| [![Today in Ocean dark mode with a running timer and pinned tasks](docs/screenshots/today-mobile.webp)](docs/screenshots/today-mobile.webp) | [![Phone timer with pause and finish controls above the navigation bar](docs/screenshots/focus-mobile.webp)](docs/screenshots/focus-mobile.webp) | [![Oli, garden progress, and achievements on a phone](docs/screenshots/garden-mobile.webp)](docs/screenshots/garden-mobile.webp) |

## Offline-first sync for the web, PWA, and desktop apps

After an online sign-in, OlivePace keeps an account-specific copy in IndexedDB and queues offline edits until you reconnect. To share timers, tasks, and history across devices, use **the same Supabase project and account** on each one. A Mac connected to your own project has a separate workspace from the hosted app.

Wait for **Synced** before switching devices or signing out. If edits conflict, compare the drafts and download a copy before choosing which to keep. Signing out clears that account’s local cache.

### Privacy, pricing, and open source

| Topic | What to expect |
| --- | --- |
| Cost and license | OlivePace is free, with no ads. The source is available under the [MIT License](LICENSE). |
| Account data | The hosted app syncs your workspace with Supabase. The [local preview](#run-locally) uses sample data stored in your browser. |
| AI | No AI service is required for planning, tracking, or reviews. |
| Timer flexibility | No strict timer penalties, forced breaks, or lost XP for taking time off. |

<details>
<summary>Exports, restore, and account deletion</summary>

Export a CSV to analyze focus intervals by task and category, or a JSON backup to restore your workspace. Exports exclude credentials but can contain personal information.

Finish any active timer before restoring. Review the backup before confirming replacement. If another device changes the workspace, open a fresh restore preview. A timer saved in a backup returns paused. Deleting an account removes its authentication and database records. Downloaded files remain on your device.

</details>

## FAQ

### Is OlivePace free?

Yes. The timers, planning tools, reports, palettes, and optional Garden are free. You can also [run the source locally](#run-locally).

### Does OlivePace work offline?

Yes. Sign in online first. OlivePace queues offline edits and syncs them when you reconnect. Wait for **Synced** before changing devices.

### Does OlivePace support Arabic RTL?

Yes. Select **العربية** for Egyptian Arabic with right-to-left navigation. [See the Arabic dashboard](#english-and-egyptian-arabic-rtl-support).

### Which platforms does OlivePace support?

Use the [web app](https://olivepace.vercel.app/today) on a phone or computer, install the PWA in a supported browser, or choose a [Windows, macOS, or Linux download](#desktop-downloads). The [Mac installer](desktop/mac/README.md#install-it) requires Apple silicon, macOS 14 or later, and your own Supabase project.

### How do I try OlivePace without an account or self-host it?

For sample data, [start the development server](#run-locally) and open `/preview`. For a private workspace, [configure your own Supabase project](#account-setup) and open `/sign-in`.

## Run locally

Use **Node.js 24** ([pinned version](.nvmrc)) and **npm 11**. From the repository root, run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [the local preview](http://127.0.0.1:3000/preview). No account, environment file, or Supabase project is required. The preview stores sample data in this browser under `olivepace:preview:v1`. Production builds disable `/preview`.

### Account setup

The private `/today` workspace requires a verified account. Sign-in actions stay disabled until you configure Supabase.

<details>
<summary>Configure Supabase and test the installable build</summary>

1. Create an isolated project on the Supabase Free plan. Review the [migrations](supabase/migrations) in numeric order, back up the target, and inspect the Supabase CLI dry run before applying changes. The local database tests rehearse rollback and reapplication.
2. Copy [`.env.example`](.env.example) to `.env.local` and set only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Restart the server after changes. Keep service-role keys, OAuth secrets, and mail credentials out of the client.
3. Configure email OTP with six-digit codes, expiry, resend limits, and a verified sender. Enable Google with the Supabase callback and allow the exact web redirect, such as `http://127.0.0.1:3000/auth/callback`. Use the same hostname throughout the flow. Verify both methods reach one confirmed account.
4. For a production-mode PWA test, run `npm run build` followed by `npm start -- --hostname 127.0.0.1 --port 3100`. Use the matching callback for port 3100. Service workers run in production builds. After an online sign-in, the last verified account can reopen offline on that device. Close all tabs to activate a waiting update.

</details>

<details>
<summary>Build the desktop app</summary>

For Windows and Linux, use a verified account. Supply the two public Supabase settings at build time or on first launch. For Google sign-in, add `http://127.0.0.1:*/auth/callback/*` to the Supabase redirect allowlist. The system browser returns to a temporary loopback listener with a random port and path.

After the root `npm ci`, install the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. For Windows, run

```sh
npm ci --prefix desktop
npm --prefix desktop run check
npm --prefix desktop run assets
npm --prefix desktop run tauri -- --bundles nsis,msi
```

On Linux use `--bundles appimage,deb`. For the native macOS menu bar and windows, follow the [Mac build instructions](desktop/mac/README.md#build-it). Tauri writes to `src-tauri/target/release/bundle/`. The [Electron build](desktop/electron), used for the Linux packages, has separate dependencies. Run `npm ci --prefix desktop/electron` followed by `npm --prefix desktop/electron run package:win` or `package:linux` on the target platform. Local builds are unsigned and may trigger operating system warnings.

</details>

## Architecture

The web app uses Next.js App Router, React, strict TypeScript, and Serwist for the PWA service worker. Supabase provides authentication, PostgreSQL, and Realtime.

| Code | Responsibility |
| --- | --- |
| [Shared interface](desktop/mac/README.md) | [@iikareem](https://github.com/iikareem) contributed the [Mac app](https://github.com/zaitounish/OlivePace/pull/1) and [Mac password sign-in and installer guide](https://github.com/zaitounish/OlivePace/pull/2). Web and desktop reuse the workspace, sheets, and timer. [Portable styles](src/app/portable.css) adapt the layout for smaller screens. |
| [Focus](src/features/focus) | Timestamps and active intervals keep Today, Focus, and the floating timer on the same clock. |
| [Offline sync](src/features/sync) | Account-scoped storage, operation IDs, and revision checks protect queued changes and retries. |
| [Database](supabase/migrations) | PostgreSQL row-level security and ownership checks restrict access to each account’s records. |
| [Desktop](desktop) | Tauri 2 on Windows and macOS and [Electron](desktop/electron) on Linux provide native windows, tray controls, and shortcuts. |

**Self-hosted upgrades.** Back up your database and review the Supabase migration dry run before upgrading clients. Installations older than 0.2.0 need the [category migration](supabase/migrations/20261229203738_managed_categories.sql). This branch also requires the [planning migration](supabase/migrations/20261231083400_planning_editors.sql).

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Vitest covers the timer, workspace logic, sync, and disposable PostgreSQL tests. End-to-end sign-in, live cross-device sync, and native upgrades still need verification on real devices.

<details>
<summary>Test the shared interface with Python Selenium</summary>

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
| `python tests/e2e/native_desktop.py` | Check the built Windows Tauri app. It opens real windows for about a minute, so leave the computer alone meanwhile |
| `python tests/e2e/shared_production.py` | After `npm run build`, verify route protection, the offline shell and all cached scenes using a temporary local server. |

The [setup runner](scripts/finish_setup.py) tracks additional checks. Migrations and live test writes require separate approval.

</details>

## Open source and license

OlivePace is an open-source project by [@zaitounish](https://github.com/zaitounish). The source code is licensed under the **[MIT License](LICENSE)**.

Copyright © 2026 OlivePace contributors.

<details>
<summary>Design credits and third-party notices</summary>

The OlivePace mark is an original SVG. The two grove illustrations were generated for the project and stored locally as WebP assets. The [UI components](src/components/ui) adapt [shadcn/ui](https://ui.shadcn.com/) patterns and use [Lucide](https://lucide.dev/) icons. The [Google mark](https://www.gstatic.com/images/branding/product/2x/googleg_48dp.png) identifies Google sign-in under [Google’s branding guidelines](https://developers.google.com/identity/branding-guidelines). Third-party code and assets retain their respective terms. See the [third-party notices](public/third-party-notices.txt).

</details>
