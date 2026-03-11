# CLAUDE.md — Financial Calendar

## Project overview
Financial task calendar for seQura Finance team. Tracks one-time, monthly, and quarterly tasks across four teams (Accounting, Treasury, Strategic, Corporate). Sends automatic Slack alerts to #financial-calendar when tasks are overdue.

**Live app**: https://financial-calendar-sq.netlify.app
**Repo**: https://github.com/SebastianOberti/financial_calendar_sq

---

## Stack
- **Frontend**: Single HTML file (`docs/index.html`) — vanilla JS + CSS, no framework
- **Database**: Supabase (PostgreSQL) — free tier, real-time, multi-user
- **Serverless**: Netlify Functions (`netlify/functions/`) — Node.js
- **Hosting**: Netlify (auto-deploy on push to `main`)

---

## Project structure
```
docs/index.html                 ← Main app (edit this for UI/logic changes)
netlify/functions/
  slack-proxy.js                ← CORS proxy for Slack webhook
  daily-check.js                ← Scheduled cron: checks overdue tasks → Slack
netlify.toml                    ← Netlify build config + cron schedule
```

---

## docs/index.html — JS section map
The `<script>` block is organized in this order:
1. **CONFIG** — `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `CALENDAR_HASH`
2. **CONSTANTS** — team colors, labels, type labels
3. **STATE** — global `state` object: `{ currentMonth, currentYear, tasks, filter, authenticated }`
4. **INIT** — `window.onload`, password auth, `loadTasks()`
5. **SUPABASE HELPERS** — `loadTasks()`, `createTask()`, `updateTask()`, `deleteTask()`
6. **CALENDAR ENGINE** — `buildCalendarGrid()`, `getTasksForDay()`, `isOverdue()`, `scheduleNext()`
7. **UI / RENDER** — `renderCalendar()`, `renderModal()`, `renderToast()`
8. **EVENT HANDLERS** — click day → add modal, click task → edit modal

---

## Supabase table schema

```sql
CREATE TABLE tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  description text,
  team        text NOT NULL CHECK (team IN ('accounting','treasury','strategic','corporate')),
  type        text NOT NULL CHECK (type IN ('once','monthly','quarterly')),
  due_date    date NOT NULL,
  done        boolean NOT NULL DEFAULT false,
  done_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Allow public read/write (access controlled by app password)
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public access" ON tasks FOR ALL USING (true) WITH CHECK (true);
```

---

## Environment variables (Netlify dashboard)
| Variable            | Description                                    |
|---------------------|------------------------------------------------|
| `SLACK_WEBHOOK_URL` | Incoming Webhook URL for #financial-calendar   |
| `SUPABASE_URL`      | Supabase project URL                           |
| `SUPABASE_ANON_KEY` | Supabase anon key (for daily-check function)   |

> `SUPABASE_URL` and `SUPABASE_ANON_KEY` are also embedded in the HTML — they are public-safe (Supabase anon key is restricted by RLS policies).

---

## Password protection
The app is password-protected client-side using SHA-256 hashing (same approach as BC Growth Finance tab).
`CALENDAR_HASH` in `docs/index.html` is the SHA-256 hash of the password.

To change the password, generate a new hash in the browser console:
```js
crypto.subtle.digest('SHA-256', new TextEncoder().encode('newpassword'))
  .then(b => console.log([...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')))
```
Then replace `CALENDAR_HASH` in `docs/index.html`.

---

## Deploying changes
1. Edit `docs/index.html` (and/or Netlify functions)
2. `git add`, `git commit`, `git push`
3. Netlify auto-deploys in ~1 minute

To test locally: open `docs/index.html` directly in a browser.
Note: Slack button won't work locally (needs Netlify function URL).

---

## Cron schedule
`daily-check.js` runs every day at 9am UTC (`0 9 * * *`).
It queries Supabase for tasks where `done = false AND due_date < today`, groups by team, and sends a Slack message if any are found. If nothing is overdue, it stays silent.

---

## Adding a new team
1. Add the team slug to the `CHECK` constraint in Supabase (or just allow it by removing the constraint).
2. Add an entry to `TEAMS` constant in `docs/index.html` with `{ label, color, icon }`.
3. The rest of the UI adapts automatically.

---

## Task recurrence logic
- **once**: No recurrence. When marked done, stays done.
- **monthly**: When marked done, `scheduleNext()` creates a new instance with `due_date + 1 month`.
- **quarterly**: When marked done, `scheduleNext()` creates a new instance with `due_date + 3 months`.
