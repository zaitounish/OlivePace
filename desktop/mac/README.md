# OlivePace for Mac

A Mac app for OlivePace, built with Tauri 2. It shares its screens, account, data, timer and sync rules with the web, Windows and Linux apps. It speaks English and Egyptian Arabic.

![Today with a running timer, the day's tasks and habits.](screenshots/today.webp)

| Focus | Habits in dark mode |
| :---: | :---: |
| ![A running session in front of the olive grove.](screenshots/focus.webp) | ![A week of habits with their targets.](screenshots/habits-dark.webp) |

![Three states of the Calm menu bar panel above the three sizes of the floating timer.](screenshots/menu-bar.webp)

The pictures show sample data.

## What the Mac adds

- **Menu bar.** The timer stays in the menu bar. Click it for a panel to start, pause and finish a session, check off tasks and habits, or add a task. Settings has five panel styles.
- **Quick adding.** Write "Send the draft tomorrow 3pm 45m #Design !high" and the app fills in the date, length, category and priority. It understands Arabic too. Paste a list to add many tasks at once.
- **Floating timer.** Three sizes that stay above other windows.
- **Focus backgrounds.** Ten pictures and a plain one. The app can also change them with the time of day.
- **Mac menus and keys.** Right-click menus, light and dark mode, launch at login, and shortcuts that work from any app. Set these in Settings.

| Key | Action |
| --- | --- |
| ⌘N, ⇧⌘N | New task, new idea |
| ⌘1 to ⌘7 | Go to a page |
| ⌘F | Search tasks |
| ⌘Return, ⇧⌘Return | Start or pause, finish the session |
| ⌘, | Settings |

Closing the window leaves the timer running in the menu bar. Choose **Quit OlivePace** or press ⌘Q to stop the app.

## Install it

You need a Mac with Apple silicon and macOS 14 or later. The installer has no server inside, so you connect it to your own free Supabase project.

1. Download [the Mac installer](https://github.com/iikareem/OlivePace/releases/download/mac-v0.2.2/OlivePace-0.2.2-mac-arm64.dmg), open it, and drag OlivePace to **Applications**.
2. Open the app. It is not notarized by Apple, so macOS blocks it the first time. Go to **System Settings → Privacy & Security** and choose **Open Anyway**.
3. Create a project at [supabase.com](https://supabase.com/dashboard). Use a new, empty one.
4. In the project, open **SQL Editor**, paste all of [olivepace-database.sql](https://github.com/iikareem/OlivePace/releases/download/mac-v0.2.2/olivepace-database.sql), and run it once. It is every file of [supabase/migrations](../../supabase/migrations) in order.
5. Click **Connect** in the project and copy the **Project URL** and the **publishable key**, which starts with `sb_publishable_`. Paste both into OlivePace. Never use the secret or service-role key.
6. Choose **Use a password → New here? Create an account**. Use the email of your Supabase account, because a new project only sends mail to its own team. Open the link in the mail. The page it leads to may not load, which is fine. Go back to the app and choose **I opened the link**.

## Build it

You need a Mac with macOS 14 or later, the Xcode Command Line Tools, [Rust](https://rustup.rs) and Node.js 24.

From the root of the repository:

```sh
npm ci
npm ci --prefix desktop
cd desktop/mac
npm run tauri
```

The app and the installer are written to `desktop/mac/dist/target/release/bundle/`, in `macos/` and `dmg/`.

The build is not notarized by Apple. On another Mac, macOS blocks it the first time. Open **System Settings → Privacy & Security** and choose **Open Anyway**.

### Connect it to a server

The app needs an account, so it needs a Supabase project with the [migrations](../../supabase/migrations) applied, including `20261231083400_planning_editors.sql`. Put its two public values in `.env.local` at the root before building:

```sh
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
```

People can sign in with a six-digit code, Google, or an email and password. A new Supabase project mails a link instead of a code, and only to members of its own team, until you set up SMTP and put `{{ .Token }}` in the email templates. Registering with a password works with the link too.

Without the two values, the app asks for the project on first start. Never use a service-role or secret key here. For Google sign-in, allow `http://127.0.0.1:*/auth/callback/*` as a redirect in Supabase.

### Try it without an account

This builds a separate app named OlivePace Check with sample data. It never touches your real data.

```sh
OLIVEPACE_SAMPLE=1 npm run tauri -- --features sample --bundles app \
  --config '{"productName":"OlivePace Check","identifier":"app.olivepace.mac.check"}'
```

## Where your data is

| What | Where |
| --- | --- |
| Sign-in | Keychain, under `app.olivepace.mac` |
| Offline copy and changes waiting to sync | `~/Library/WebKit/app.olivepace.mac` |
| Window position and Mac settings | `~/Library/Application Support/app.olivepace.mac` |

Signing out clears the account's offline copy. Wait for **Synced** first, or export a backup.

## Work on it

The Mac interface in this directory is also the source for the web, Windows and Linux apps. Edit shared pages, sheets, the sign-in form and the floating timer here. Test a change in the local web preview as well as the Mac build. Native menus, the menu bar, window management and Keychain stay in the Mac host. Other clients load `src/app/portable.css` for small screens and portable controls.

| Folder | What it holds |
| --- | --- |
| `pages`, `sheets`, `panels`, `parts` | The screens and their pieces |
| `smart` | Quick adding, dropdowns and suggestions |
| `scenes` | The Focus picker and scene logic. Artwork lives in the root `public` directory. |
| `shared` | Hooks for these screens and adapters for the native host |
| `src-tauri` | The Rust side: windows, menu bar, menus, Keychain and sleep |
| `design` | Sample data and the tool that renders every screen |

Data rules, sync and storage come from `src`. The shared screen hooks use explicit imports on every platform. The Mac bundler also redirects selected imports to its native versions. The timer snapshot and commands live in `src/features/focus/timer-protocol.ts`. `shared/originals.json` names the source of each copy. **When one of those files changes in `src`, bring the change into its copy.** The build stops if a copy and its original end up in the same app.

### Check it

To compile only the interface and reference fixtures from any platform, run `npm --prefix desktop/mac run assets -- --ui-only` from the repository root. This skips native icon generation.

Run these in `desktop/mac`. The screen tests need Google Chrome in `/Applications`, and skip themselves without it.

```sh
npm run check
npm test
npx eslint . --max-warnings 0
(cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test)
```

`npm run design today focus-dark` renders screens to `dist/design`. Set `MAC_DESIGN` to a folder of reference images with the same names to compare against them.

## Not there yet

- The app does not update itself.
- Sign-in and sync with a live server, notifications and waking from real sleep still need testing on a real account.
- It was only built and tried on Apple silicon, not on an Intel Mac.
