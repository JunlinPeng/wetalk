# Wetalk

Wetalk is an AI speech-practice web app for students. It has three practice
modes - Impromptu Speech, Vericant Interview and TOEFL Oral Preparation - with
timers, live speech transcription where the browser supports it, rubric-based
scores and an AI examiner for feedback. Completed daily assignments appear automatically
in the cloud-synced Previous Work sidebar.

**Live site:** <https://junlinpeng.github.io/wetalk/>

Wetalk follows your device’s appearance setting across the website. Light mode uses
Paper & Pine and dark mode uses Midnight & Mint. An open practice session updates
as soon as the setting changes. All pages use
Times New Roman and support reduced motion and increased contrast.

In the practice workspace, **Settings → App language** follows the device language
by default. Choose English, Spanish or Simplified Chinese to set the interface
language for this browser. Each practice session keeps its own speaking language.

Visitors can draw five warm-up cards on the homepage before signing in. During
practice, the ring around the countdown shows how much time remains. Both
interactions follow the device’s reduced-motion setting.

## Daily practice

Open a section to see its assignment for today. Impromptu starts with one minute
to prepare and up to three minutes to speak. Interview starts with the full
interview, and TOEFL starts with a full question set. Finish early if you have
said what you wanted to say.

The next assignment targets one skill from that section. It explains how to
practise, how long to spend, and what to look for in the answer. Two successful
attempts at the same level unlock the next challenge. Daily results and feedback
are saved with the account's existing practice history. Free practice is available
between assignments.

Assignments use the saved results even when AI feedback is unavailable. DeepSeek V4 Pro can
quote the learner’s answer, assess it against the section rubric and prescribe a drill
with a measurable goal. The coach also considers up to two recent goals from the same
section and language. Selected
content exercises include a curated lesson when the topic matches.

## Free practice modes

- **Impromptu Speech** - draw an NSDA-style topic (12 languages, difficulty and
  subject-field filters), prepare and speak under the 7:00 clock with a 30-second
  grace, then get scored on organisation, analysis, delivery and creativity.
- **Vericant Interview** - the five-section K-12 admissions interview flow with
  questions read aloud one at a time, per-section timers, transcripts and an SEE
  (SEE) rubric score out of 6 with AI examiner feedback.
- **TOEFL Oral Preparation** - official TOEFL Speaking question sets (four
  questions each, 45 seconds per answer) scored on Delivery, Language Use and
  Topic Development, with AI examiner feedback.
- **Previous Work** - every finished session (prompt, scores, transcript, tips,
  AI feedback) is stored in the account's cloud history and can be reopened or
  deleted from the sidebar.

## Accounts and data

The live site is connected to a Supabase project: sign-up/sign-in are real
(email + password, and GitHub sign-in when the provider is enabled), practice
history syncs to the account, and every row is protected by row-level security.
The browser only ever holds the public publishable/anon key.

AI feedback is included with the account through a Supabase Edge Function proxy
(DeepSeek server-side, no user API key) with a daily allowance (20 requests per
user per day and a global 500/day cap). Rule-based coaching tips always work,
even when AI is unavailable.

If you fork the repository without configuring Supabase, the app automatically
runs in **Preview mode**: accounts and history stay in the browser and a slim
banner says so, so the site still works end-to-end before a backend exists.

Saved practice history is cached separately for each account on a shared device.
Older versions used a single browser cache without account identifiers. That cache
is preserved on the device. Only account-owned cloud sessions are restored
automatically when upgrading.

Setup guides:

- [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) - connect a free Supabase project.
- [docs/AI_PROXY_SETUP.md](docs/AI_PROXY_SETUP.md) - deploy the included AI proxy.
- [docs/OPTIONAL_SETUP.md](docs/OPTIONAL_SETUP.md) - OAuth, custom email, domain.

## Run locally

No build step - plain HTML/CSS/JS. Serve the folder over HTTP so Web Speech and
localStorage behave correctly:

```bash
python -m http.server 8080
# open http://localhost:8080/ (landing) or http://localhost:8080/app.html
```

`app.html` is the practice workspace and requires a signed-in account (use
Preview mode, or connect Supabase as above).

## Project layout

```
index.html              marketing landing page
app.html                Wetalk v2 practice workspace (the app)
signup.html signin.html signup / sign-in (Supabase auth)
reset.html reset-password.html   password reset flow
404.html                branded not-found page
v2/                     Wetalk v2 app assets (css + js + data)
images/                 Vericant / TOEFL topic illustrations
js/config.js            public runtime config (empty = Preview mode)
js/auth.js              accounts, session, OAuth, password reset
js/store.js works.js    legacy cloud/local works sync
js/llm.js               AI routing: included proxy -> personal key -> offline
js/ui.js                shared UI helpers (toasts, transitions)
js/vendor/supabase.js   pinned supabase-js v2 UMD
v2/js/app.js            practice workspace logic (modes, timers, scoring, history)
v2/js/v2-ai.js          TOEFL / Vericant examiner prompts through the AI proxy
v2/js/v2-cloud.js       cloud sync for the Previous Work sidebar
supabase/schema.sql     profiles / works / sessions tables + RLS
supabase/functions/     ai-feedback Edge Function (DeepSeek proxy + quota)
supabase/migrations/    incremental SQL migrations
scripts/                serve / configure_supabase / deploy_ai_proxy / verify_live
tests/                  dev-only unit + Playwright end-to-end tests
docs/                   setup, architecture and testing docs
```

The original prototype pages from the first web version (topic.html, script.html,
schedule.html, practice.html, checkin.html, impromptu.html, works.html) are still
in the repository but are no longer linked; `app.html` is the product.

## Deploy

GitHub Pages serves the `main` branch directly (legacy branch source, repo root).
`.nojekyll` keeps Pages from running Jekyll. Push to `main` and the site redeploys
automatically.

```powershell
powershell -File scripts/verify_live.ps1   # smoke-test the deployed site
```

## Tests

Dev-only tooling; the shipped site stays dependency-free.

```powershell
# unit + e2e (needs node, playwright-core and Microsoft Edge)
node tests/run-all.js
```

See [docs/TESTING.md](docs/TESTING.md).

## Notes

- Live transcription and text-to-speech use the browser's Web Speech APIs
  (best in Edge/Chrome). When unavailable, a text box lets you type your answer
  so you can still practise and get scored. Signed-in learners can enable DeepSeek recording
  transcription in Settings for a visit and review each transcript before scoring.
  Urdu continues to use browser dictation or typed answers.
- AI feedback needs a signed-in account; the rule-based tips always remain.
- AI quota resets on the UTC day.
