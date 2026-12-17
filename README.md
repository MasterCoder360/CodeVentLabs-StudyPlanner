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

- **Navbar** — same look as `labs.cosmospark.org` and `courses.labs.cosmospark.org`: links on the left, the CodeVent Labs logo in the centre, the account and cart icons on the right. The bar is white at the top and turns into the blue pill after you scroll. On small screens the links move to a second row.
- **Footer** — the CodeVent Labs footer with links to the labs site, accounts and the install page.
- **Brand icons** — `favicon.ico`, `favicon.svg` and `apple-touch-icon.png`.

The navbar links open the live CodeVent Labs pages:

| Link | Goes to |
| --- | --- |
| Home, View More, Our Goal | `https://labs.cosmospark.org` |
| Courses | `https://courses.labs.cosmospark.org/` |
| Install | `https://courses.labs.cosmospark.org/install.html` |
| City | `https://courses.labs.cosmospark.org/city.html` |
| Account icon | `https://courses.labs.cosmospark.org/account.html` |
| Logo | `/` (Study Planner home) |

## Files

- `index.html` — the page shell: navbar, app root, footer and the app bundle.
- `navbar.css` — navbar and footer styles (the `cvl-` classes).
- `navbar.js` — adds the blue pill on scroll and keeps the app below the bar.
- `assets/` — the original Study Planner bundle (unchanged).
- `favicon.ico`, `favicon.svg`, `apple-touch-icon.png` — CodeVent Labs icons.
- `navlogo.png`, `navlogo2.png` — CodeVent Labs logo (dark and light versions).
- `404.html` — a copy of `index.html` so deep links such as `/stats` work on a static host that uses `404.html` as its fallback.

## Hosting note

The Study Planner uses root paths (`/stats`, `/subjects`, `/assets/…`). Host it at a domain root, such as a custom domain, or at a GitHub Pages user site. A GitHub Pages project page under `/CodeVentLabs-StudyPlanner/` will not load the assets or pages as they are.
