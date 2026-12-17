# CodeVent Labs Study Planner

A copy of [study-planner.freebuff.site](https://study-planner.freebuff.site/) with the CodeVent Labs site features added.

## What is in the copy

All of the Study Planner:

- **Days, Week and Month** views of the study plan.
- **Sessions** for each day, with a subject, notes, length and a focus timer.
- **Tests** with a readiness score that shows how ready you are now and how ready you will be with the planned study.
- **Subjects** and **Progress** pages.
- **Print this week**, the daily limit and the style guide.
- The plan is kept in the browser (`localStorage` key `study-planner:v2`).
- The app itself is the original built bundle in `assets/` (`index-D7vwaEw2.js` and `index-BcOJcP35.css`).

## CodeVent Labs features added

- **Navbar** — same look as `labs.cosmospark.org` and `courses.labs.cosmospark.org`: links on the left, the CodeVent Labs logo in the centre, the account, admin and cart icons on the right. The bar is white at the top and turns into the blue pill after you scroll. On small screens the links move to a second row.
- **Footer** — the CodeVent Labs footer with links to the labs site, account, admin and the install page.
- **Account sync** — the planner saves to your CodeVent Labs account (the same account as the courses site). Sign in on `account.html`; the plan is then saved in the cloud and opens on every device. A pill in the bottom-right corner shows the save state: sign in to sync, saving, saved with the time, or offline.
- **Admin panel** — `admin.html` is the owner-only dashboard. It shows accounts, sign-ups, study plan totals (accounts with a plan, planned sessions, planned tests), each account's plan summary and last save, plus the same give/take, role and message tools as the courses admin page. Other accounts get “Admins only”.
- **Brand icons** — `favicon.ico`, `favicon.svg` and `apple-touch-icon.png`.

The navbar links open the live CodeVent Labs pages:

| Link | Goes to |
| --- | --- |
| Home, View More, Our Goal | `https://labs.cosmospark.org` |
| Courses | `https://courses.labs.cosmospark.org/` |
| Install | `https://courses.labs.cosmospark.org/install.html` |
| City | `https://courses.labs.cosmospark.org/city.html` |
| Account icon | `account.html` |
| Admin icon | `admin.html` |
| Logo | `/` (Study Planner home) |

## Files

- `index.html` — the page shell: navbar, app root, footer, and the account sync scripts that start the app bundle.
- `navbar.css` — navbar and footer styles (the `cvl-` classes).
- `navbar.js` — adds the blue pill on scroll and keeps the app below the bar.
- `assets/` — the original Study Planner bundle (unchanged).
- `cloud.js` — the CodeVent Labs accounts client (shared with the courses site) plus `/api/planner` calls.
- `planner-sync.js` — checks the cloud copy before the planner starts, and saves local changes to the account after a short pause.
- `planner-sync.css` — the sync pill in the corner.
- `account.html`, `account.js` — sign in, create an account, reset a password, confirm email, sign out and see the saved plan summary.
- `admin.html`, `admin.js` — owner-only dashboard for accounts and study plans.
- `icons.js`, `account.css`, `admin.css`, `pages.css` — page styles and icons for the account and admin pages.
- `favicon.ico`, `favicon.svg`, `apple-touch-icon.png` — CodeVent Labs icons.
- `navlogo.png`, `navlogo2.png` — CodeVent Labs logo (dark and light versions).
- `404.html` — a copy of `index.html` so deep links such as `/stats` work on a static host that uses `404.html` as its fallback.

## Account sync and the API

The site calls the CodeVent Labs accounts Worker at `https://codevent-labs-accounts-u0ia1p.freebuff.site`. It uses the same accounts as the courses site:

- `GET /api/planner` — the signed-in account's saved study plan.
- `PUT /api/planner` — save the study plan for the signed-in account.

The Worker stores the plan in its D1 table `planner_progress`. Logging in on the planner and on the courses site uses the same email and password. The browser keeps its own session token per site origin, so sign in once on each origin.

Sync rule: the last save wins. The cloud copy is checked before the planner app starts; if it is newer than the local copy, the planner starts from the cloud copy. Local changes are sent to the cloud after a short pause.

When the site is hosted on a new domain, that origin must be allowed by the Worker (in `cloud/lib/http.js` of the CodeVent Labs courses repository) or the browser will block the API calls.

## Hosting note

The Study Planner uses root paths (`/stats`, `/subjects`, `/assets/…`). Host it at a domain root, such as a custom domain, or at a GitHub Pages user site. A GitHub Pages project page under `/CodeVentLabs-StudyPlanner/` will not load the assets or pages as they are.
