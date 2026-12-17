# CodeVent Labs Classroom and Study Planner

A classroom site like Google Classroom, with the [Study Planner](https://study-planner.freebuff.site/) built in as a main part of the site. It uses the CodeVent Labs navbar and the same accounts as the courses site.

## Pages

| Page | What it does |
| --- | --- |
| `/` (`index.html`) | **Classroom** home. Shows the view for the signed-in account: teacher, student, learner or owner. |
| `planner.html` | The full Study Planner (Days, Week, Month, sessions, tests, subjects, progress, print). |
| `account.html` | Sign in, create an account, reset a password, confirm email, sign out and see the saved plan summary. |
| `admin.html` | Owner-only dashboard. Set an account to **Teacher** under Mode / role to turn on teacher mode and a class. Set it to **Student** and pick a teacher to put it in a class. |

Deep links such as `/stats` use `404.html`, which is a copy of `planner.html`.

## Classroom features (about 60% of the site)

- **Teacher mode** — an account set to Teacher by the owner gets classes, a class code, a stream, classwork, a people list with each student's planner use, a class leaderboard, and the Planner tab.
- **Stream** — teachers post announcements and delete them. Students read them.
- **Classwork** — teachers give either a set of lessons from the course catalog or a planner task checklist, with a title, instructions and due date. Students can finish classwork and tick planner tasks inside the classroom, or finish lessons on Courses. They can add a note or link when finished. Teachers see each student's progress, where the work was done (Classroom or Courses), planner task ticks and any note or link.
- **People** — students see their teacher and classmates. Teachers see each student's lessons, accuracy, planned sessions and last plan save.
- **Join a class** — a learner types the class code on the Classroom page to join. The Worker sets the account to Student and links it to the class.
- **Mode** — the owner changes roles on `admin.html`. Other accounts see “Admins only”.

## Planner features (about 40% of the site)

The Study Planner sits in `assets/planner-app.js`. It is the original bundle with one small route fix, so it also loads from `planner.html`:

- **Days, Week and Month** views of the study plan.
- **Sessions** for each day, with a subject, notes, length and a focus timer.
- **Tests** with a readiness score.
- **Subjects** and **Progress** pages.
- **Print this week**, the daily limit and the style guide.
- The plan is kept in the browser under `study-planner:v2`.

The planner is a tab on the Classroom page (shown in a frame with `planner.html?embed=1`) and a full page at `planner.html`. A planner snapshot also shows the session, test, subject and focus log counts.

## Account sync

The site calls the CodeVent Labs accounts Worker at `https://codevent-labs-accounts-u0ia1p.freebuff.site`. It uses the same accounts as the courses site:

- `GET /api/planner` and `PUT /api/planner` — read and save the plan for the signed-in account.
- **Sync rule** — the last save wins. The cloud copy is checked before the planner starts; local changes are sent after a short pause. A pill in the corner shows the state.

The site needs these Worker routes (Worker version 15 or newer in the courses repository): `/api/planner`, `/api/classmates`, the teacher/class/classwork/announcement routes, `/api/assignments/complete`, `/api/admin/role` and the admin overview with planner totals.

When the site is hosted on a new domain, that origin must be allowed by the Worker in `cloud/lib/http.js` of the CodeVent Labs courses repository.

## Files

- `index.html` — Classroom page (copy of `classroom.html`).
- `classroom.html`, `classroom.css`, `classroom.js` — classroom home, role views and tabs.
- `lesson-catalog.js` — course lesson ids and titles (30 lessons) for the classwork picker.
- `planner.html`, `404.html` — the Study Planner page shell.
- `assets/planner-app.js` — the Study Planner bundle (original, with a route fix for `planner.html`).
- `navbar.css`, `navbar.js`, `planner-sync.css`, `planner-sync.js`, `cloud.js` — shared site shell, account sync and API client.
- `account.html` / `account.js`, `admin.html` / `admin.js` — account and owner pages.
- `account.css`, `admin.css`, `pages.css`, `icons.js` — page styles and icons.
- `favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `navlogo.png`, `navlogo2.png` — brand icons and logos.

## Hosting note

The Study Planner uses root paths (`/stats`, `/subjects`, `/assets/…`). Host the site at a domain root, such as a custom domain or a GitHub Pages user site. A GitHub Pages project page under `/CodeVentLabs-StudyPlanner/` will not load the assets or pages as they are.
