# Escher: case study storyline

Draft. Built from `../../../../escher-V7` (README, PRODUCT_BRIEF, sketches, apps). Follows the CourseHub structure: problem, then solution, then product, then how it's built, then reflection. Headings are plain nouns, and each body is 1 to 3 sentences.

Built as `index.html` + `escher.css`. Product screens are drawn in HTML by `scripts/escher-screens.mjs` (styles in `screens.css`, behaviour in `screens.js`) from the prototype's seeded demo estate, with a neutral user (Sam Rivera) and the bucket name the hero uses (`sellers-exports`). The old screenshots stay in `media/` but are no longer on the page; the sketches still are. Screens of the Cloud estate view and the estate-header sketch were left out because they show a real account name and ID.

The page stays behind the password gate. Leave out customer names, design-partner names and anything from `.env` or `docs/_raw`.


> **Edited 2026-12-03 (3-30-3 review).** Copy went from 2,191 to 1,745 words and 23 sections to 18. Visuals and stat rows that carry the story stay. The sections below are the original plan. What changed:
> - Merged: Sketches into How we worked, Scanning into Data model, Model layer and Token optimisation into Models and tokens, Tools into Architecture, What I learned into Outcome.
> - Cut: Fig 2 (stops) and the Web / Electron / Tauri builds row.
> - Fig 3 was redrawn as the Outcome figure: one React frontend feeding the browser prototype (demos) and the Tauri app (product), using a real screen.
> - The hero facts gained an Outcome line. The hero pin is 45vh per step (was 80vh).
> - The figure generators skip markers that are no longer on the page.
>
> **Round 4 (2026-12-03).** One incident runs through the page: sellers-exports, read by exports-cdn (public URL) and batch (IAM role). The hero, Ask, Generative UI (compare, streaming, citations), Plan and execute and Design mode all use it. The main story ends with How we worked and Outcome; the six system-design sections follow as collapsible Engineering notes. Figures use flat fills and soft shadows instead of dithering. Phones scroll product screens sideways.
>
> **Round 5 (2026-12-03), Perry W structure.** Each chapter now has a small label and a sentence headline, two-column text (subheading left, story right), numbered figures with a type tag (1.0 … 8.0), and a Highlights block under the hero. Decisions are side-by-side options with pros and cons (4.1, the three fixes for sellers-exports). Copy is first person, told as "first try, what broke, what changed". This replaces the plain-noun-heading rule at the top of this file. Built with a one-off script; the generator markers are unchanged.
>
> **Round 6 (2026-12-03).** Added: painted backgrounds (`media/bg-*.webp`, painted in code) behind screens, highlights, the finding anatomy, the report and the end card; four picture highlights; Fig 1.0, $723B with the ~$210B (29%) wasted slice and the twelve tabs where the answers live; Fig 2.2, anatomy of a finding; Fig 3.0, a generated report with metric cards, a callout, charts in three tabs and its OpenUI Lang source (data from the prototype's report showcase, `apps/prototype/src/genui/showcase.ts`, metric made consistent with the trend); a Looking back chapter with the three lessons and an end card. Removed the label dots. Spacing follows one scale (`--sp-1` to `--sp-12`). Swatch tiles were renamed `.swt` (the site bar owns `.sw`). Behaviour in `r6.js`.
>
> **Round 7 (2026-12-03).** Backgrounds are now public-domain paintings from the Art Institute of Chicago (`media/paint-*.jpg`, credited at the end of Looking back); the code-painted ones are gone. Frames are 5px. No monospace anywhere on the page, generators included. Generative UI is four figures: 3.0, one answer in three views (rendered, text only, source); 3.1, a new ten-component bento; 3.2, Every bar at 1; 3.3, citations. The old compare and stream figures are cut. The copy says Escher moved from OpenUI Lang to its own renderer; the source view uses the statement form until a real sample of the new format replaces it. Architecture and Data model are now main chapters; Execution, Models and tokens, Evaluation and Desktop app stay as notes. Role line says Design engineer.

---

## Hero
- **Title:** Escher
- **Line:** An AI interface for running a cloud estate. Ask about cost, security or reliability, and get an answer you can check and act on.
- **Facts:** Role: Product designer; built the entire prototype repo (design, sketches, prototype, design system, agent governance); now also builds the Tauri app frontend · Company: Tessell · Platforms: desktop app (product), web prototype (this work) · Team: two product designers · Year 2026
- **Visual:** the logo mark, then a scroll-pinned story like the OpenFOAM Studio cover: one question ("Are any of our S3 buckets actually public right now?") told in seven steps (Scan, Ask, Look up, Answer, Plan, Fix, Sync) on an isometric bench built with the Anatomy kit. Four machines joined by cables: your device (the app, plus the local estate as a drawer of index cards and the approval key), the Escher server (writes every script and answer), AWS (41 buckets, the account switch, and the CDN, export job and analytics that read them). The device runs every call with keys from its keychain. Plan shows three fixes with their blast radius painted on the tray: delete the bucket, block the account, make the bucket private. Data from the seeded S3 public-access and remediation stories. Built by `scripts/escher-hero.mjs`. Scrolling sets a target step and the bench plays every step on the way there, faster when it is behind, so a fast scroll never skips one; a step chip jumps straight to its step.

## 01 The problem
Companies were forecast to spend $723 billion on public cloud in 2025, and nearly a third of it is wasted. When something breaks, the answer is spread across a dozen consoles, runbooks and people's heads. AI can answer fast, but no engineer will put an answer they can't check on call.

- **Stat row** (large numbers, CourseHub hero style):
  - **$723B**: public cloud spend in 2025 (Gartner)
  - **29%**: estimated share of that spend wasted (Flexera, 2026)
  - **84%**: organisations that call managing cloud spend their top challenge (Flexera, 2025)
  - **60%+**: outages that cost $100K or more (Uptime Institute, 2022)
- **Three labels:**
  - **Scattered:** cost, security and performance data live in separate tools.
  - **Untrusted:** confident prose isn't evidence.
  - **Manual:** fixes are still hand-written in Python, Bash and Terraform.
- **Closing line:** The data to fix all of this already exists. Nothing connects it, checks it and acts on it safely.
- Put the sources in small type under the stat row. Swap in Tessell's own numbers if there are any you can share.
- **Visual:** Fig 1, an Anatomy bench (static, built by `scripts/escher-figures.mjs`): seven tools (safe, terminal, runbooks, desk phone, alert beacon, adding machine, latency gauge), six cables ending in loose plugs that all point at an empty middle. The beacon pulses red. The three labels use Phosphor icons.

## 02 Who it's for
A staff-level SRE who owns production reliability and writes the runbooks today. Their test is simple: would I put this on call?
- The same estate serves 7 roles: Admin, SRE, SecOps, DevOps, FinOps, Platform, Compliance.
- **Visual:** a grid of seven role cards, SRE as the tall dark card. Each card's topics follow `docs/testing/prompt-matrix.md` (70 persona journeys).

## 03 The model
Every cloudops task is one of five steps: Design, Develop, Detect, Debug, Deploy. Building something new and fixing something broken both end at Deploy.
- **Diagram:** the D5E loop with its two arcs.
- **Three surfaces:** Reactive (an alert arrives with context), Interactive (ask anything), Proactive (Escher proposes work itself). Each gets a Phosphor icon tile, as do the principles and the lessons.

## 04 Principles
- **Grounded:** every claim cites live estate data, and missing data is said plainly.
- **Safe:** plans are reviewable diffs, with approval, dry run and rollback.
- **Earned trust:** each playbook moves from shadow to live on evidence, and one break-glass switch caps everything.

## 05 Sketches
Stakeholder ideas became HTML sketches people could click before any of them reached the prototype. 24 sketches, from knowledge base to model failover.
- **Visual:** horizontal strip, like CourseHub's wireframes. Pick 4 to 6: `turn-journey`, `rich-thinking`, `design-mode`, `execution-in-chat`, `kb-as-chat`, `notifications`.

## 06 Ask
Type a question and the answer comes back as interface: charts, tables and cards built for that question, each one citing its data.
- Before/after pair: a plain text answer vs a gen-UI answer.
- **Visual:** two HTML screens: Home (greeting, composer scoped to prod, suggested questions; the composer types a few of them) and the scan answer with the critical finding open in the canvas.

## 07 Report
Reports run in two passes. The first finds the facts and the second writes them up, so the prose can't claim more than the data shows.
- **Visual (in Ask):** pass 1's tool calls on the S3 story, then `open_report`, captured and never run; pass 2's report with each number citing its call. Hover a number to light its call; an idle tour cycles them. Source: DECISIONS #104.

## 07b Generative UI
- **Same question, two answers:** the prototype's cost story ("our bill jumped 31%") answered as plain text and as interface, with a toggle, numbered notes and three counts computed from the two answers: words before the answer (104 vs 0), claims with a source (0 vs 4), next steps one click away (0 vs 3). Citations open a popover with source, key values and "data as of". Source: `components/CostSpikeStory.tsx`, `genui/prompt/chat-rules.ts`.
- **Built while it streams:** OpenUI Lang types in; the root names five parts, so the layout exists before any part does, and each part fills when its line parses. A waiting counter shows forward references resolving.
- **One question, one form:** the component tiles each carry the question they answer.
- **Answers you can check:** the three citation kinds (evidence, inference, assumption) and a findings card with a "who wrote it" toggle: the model writes the headline, lead and notes; `build_findings` supplies the rows (DECISIONS 2026-07-27).
- **Cols:** charts with measured labels (`fit-text.ts`), figures sanitised with no outside URLs and widgets in a sandboxed frame (`figure-sanitize.ts`, `widget-frame.ts`), guards in code.

## 08 Plan and execute
A fix arrives as a plan you can read like a diff. You approve it, dry-run it and watch it run, with a record of why every step happened.
- **Visual:** the same frame as One turn (screen, dark drawer underneath, steps as the timeline), in seven steps: ask about finding F-1 from its canvas (the finding rides along as context); three options with blast radius from the estate graph (private behind the CDN, account-wide block, delete); three `ask_user` questions (keep exports-cdn, when, who to tell) with what was looked up instead of asked; plan P-1 with five steps (three from the S3 block public access playbook, two new for origin access control), parameters, blast radius graph and rollback; change set C-1 with the two new files reviewed and a dry run; run E-1 approved once, with step 4 asking again; then four fresh reads (access block, anonymous GET 403, exports-cdn 200, posture re-scan) that resolve the finding and post to #seller-platform. Built by `scripts/escher-screens.mjs` (`run.css`, `run.js`, shared `player.js`).

## 09 Design mode
Operators write playbooks by talking them through instead of scripting them. Imported runbooks become playbooks too.
- **Visual:** one screen with two views, the library home (17 published, 4 drafts, 96% average success, 4 need attention) and the S3 Lifecycle Policy playbook.

## 10 Agents
Agents start in shadow mode, earn a scorecard, then go live one playbook at a time.
- **Visual:** the agents page with the seven seeded agents and the drafted Cert-expiry watcher. "Pull break glass" turns every agent that can act into propose-only on the screen.

## 11 Design system
One token file builds CSS variables, a Tailwind theme and typed tokens, and every app reads from it. Change a colour once and every app picks it up. 89 semantic tokens (colour, space, radius, type, shadow), set in Geist and Geist Mono. Lay it out like CourseHub's colour, type and components section.

## 12 How it's built
- React + Vite, client-only, with a synthetic estate (the real product is a Tauri desktop app).
- Gen-UI over OpenUI Lang. Typed stores behind a Repository.
- pnpm + Turborepo monorepo: apps plus a shared design-system package.
- Share links in Vercel Blob. Password-gated deploy.
- **One turn:** one question ("Are any of our S3 buckets actually public right now?") played through the app in the five steps, with a dark drawer docked under the screen showing what runs underneath: the request (Opus 5.5, cached system prompt, scope frozen, the 14-tool Ask catalog with control tools marked captured-never-run), a waterfall of five read-only calls in three rounds, the OpenUI Lang lines filling the answer, pass 1 vs pass 2 (`tools: none`), and the `scan_findings` row with model-written headline and notes, then the save. A scripted pointer clicks send, the follow-up and Save. The five steps below are the timeline: progress bars, click to jump, pause in the drawer. Built by `scripts/escher-screens.mjs` (`turn.css`, `turn.js`).
- **Logos:** real marks (Simple Icons, CC0; AWS wordmark from gilbarbara/logos, CC0; AWS service icons from the prototype) on the stack list, the architecture and desktop diagrams, the three builds and the token pipeline in Design system.

## 13 How we worked
One governed repo for people and AI agents: rules, an agent roster, issue-first changes and a decision log. Vision became sketches, and approved sketches became the prototype.
- This part is unusual, and it's probably the strongest section. Consider giving it more space.

## 14 Outcome
Tessell uses the prototype to demo Escher to potential customers and investors. Its frontend code moves straight into the Tauri app, so the prototype is a working spec as well as a demo.
- **Visual:** Fig 3, an Anatomy bench: the frontend as a cartridge in a dock, cabled to a demo screen and a laptop running the Tauri app. Both screens show the same dashboard; a pulse leaves the dock on both cables and both charts update together.

## 15 What I learned
- **A bigger role.** I started as a product designer making a prototype. Now I build the frontend of the Tauri app as well.
- **A different process.** Design happens in working code instead of static mockups, and the sketch, the prototype and the shipped frontend are the same material.
- **A faster pace.** Ideas go from sketch to something people can click in days, not weeks.

Note: leave the layoffs off the page. "I now own the app's frontend" says the same thing without the backstory.

## Round 9 (2026-12-04)
- Scroll hero removed (hero.css/hero.js no longer linked; escher-hero.mjs skips the page when markers are absent).
- Highlights rebuilt: one painted stage, eight screens in a carousel (scan, ask, look up, answer, plan, approve, confirm, automate), a server/laptop/AWS route that lights per step.
- Context: $723B said once (in the waste figure); stat tiles and list get icons; the isometric "Fig 1" bench removed; figures renumbered.
- Copy pass: instruction-style captions and formula headlines rewritten. Chapter labels get icons.

## Round 10 (2026-12-04)
- Black reserved for buttons; secondary blue for states. Autoplay no longer pauses on hover or under reduced motion. Ask screen is a real composer that types; Plan screen is a four-step plan with blast radius.
- Sources linked: Gartner $723B, Flexera 2026 29% (IaaS/PaaS only), Flexera 2025 84%, Uptime 2022. Waste bar corrected to ~$122B.

## Round 11 (2026-12-04)
- Tool tiles get icons; tile copy restored. Answer screen: 41-bucket strip graph + mind map (vertical on phones). Gen UI line chart fixed (class collision qp-line), redrawn with area and $35–50K range. Report chart and tabs moved to secondary blue.

## Round 12–13 (2026-12-04)
- Tool tiles use real logos (AWS Architecture Icons, Terraform, Confluence, PagerDuty, Slack, Jira); Runbook wiki shown as Confluence. Credits updated.
- Scan screen: estate graph with six AWS service tiles around the prod account, resource chips filling in (S3 = 41), links drawing in, graph growing; S3 counter climbs.

## Round 14–15 (2026-12-04)
- Carousel slides crisp (no will-change on the track); scan graph bigger; the three kv rows under it removed.
- Fig 2.0 is now a conversation: Sam asks "Is anything in prod open to the internet right now?" and Escher answers with a report card: KPI tiles (1 of 41 public, 2 findings, 1 internet path), a private/public donut, a how-it-is-reached diagram with AWS logos, a critical callout with sources, follow-up chips. Demo data only.
- Round 16: report card rebuilt after "amateurish" feedback. One surface with hairline dividers (no boxes in boxes), a one-line written answer above it, a 41-square bucket grid, a severity bar, a node path with real AWS logos and a flowing dashed public edge, a finding row with evidence chips and a black Plan the fix button. Also fixed the architecture diagrams, which a round 15 rename had broken (pnode → node).
- Round 17: fig 2.0 redesigned by a fresh agent from a blank page. Narrow chat (answer + report reference) and the report in the canvas: exposure map, a CloudTrail timeline (public since May 12 via the data-eng role, found May 30 at 4:21 PM), a plain-language fix diff, and a batch keeps access note. New demo facts: May 12 dates, data-eng role, origin access control fix.
- Round 18: trimmed from ~5,800 to ~3,000 readable words with a ?trim overlay (now kept at scripts/escher-trim-mode.js; re-add a loader to use it). Removed Design system, Outcome and all four engineering notes; cut subsections and blocks the owner picked; orphan captions and icon-only shells removed; figures renumbered.

## Round 19 · One S3 script

Every telling of the sellers-exports story now uses the same facts:
- Question: "Are any of our S3 buckets public?" (hero, 2.0, 4.0, One turn)
- Estate: prod, 41 buckets, 3 accounts (prod, staging, dev); public since May 12, found May 30 4:21 PM
- Readers: exports-cdn (public URL), batch (IAM role)
- Finding: F-1, "1 S3 bucket with the public-access block disabled" (2.1, 2.2, 4.0)
- Plan: 5 steps. Snapshot, create OAC, let exports-cdn read, Block Public Access, remove wildcard grant. 3 come from the S3 Public Access Lockdown playbook (34/34 runs), 2 are new; 4 writes, rollback in 1 call (hero, 4.0, 5.0)
- 3.1 now asks "Should exports-cdn keep serving these files?" (the old environment question was something the estate already knew)
