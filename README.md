# Courtside

Manage several projects and a small team of AI coding agents from one place.

Courtside keeps every task as a GitHub issue, works out its real state from pull requests, checks and reviews, and tells you what needs you next. It also makes heavy jobs such as mobile builds take turns, so that several agents do not bring your computer to its knees.

- **One board for all projects.** GitHub issues and pull requests are the only source of truth. Nothing is stored twice.
- **Small, checkable tasks.** A task is Ready only when it has a goal, a scope, a definition of done and commands that prove it.
- **You stay the coach.** Agents write and review code. Only you merge.
- **Heavy jobs take turns.** `courtside run -- <command>` waits for its turn and for enough free memory.

![The court: running tasks, what needs you, and the bench](docs/screenshots/court-desktop-light.png)

The closer a task is to the basket, the closer it is to being merged. Runs on macOS and Linux. Windows is not supported yet.

## Install

You need [Node.js](https://nodejs.org) 22.12 or newer, `git`, and the [GitHub CLI](https://cli.github.com) logged in with `gh auth login`.

In Claude Code:

```
/plugin marketplace add vanhuy-30/agent-courtside
/plugin install courtside@agent-courtside
```

On Claude Code 2.1.275 or newer, one line does both: `/plugin install courtside --marketplace vanhuy-30/agent-courtside`.

Then install the command that you and your agents call. The plugin already contains it (use the version you installed):

```bash
node ~/.claude/plugins/cache/agent-courtside/courtside/0.1.0/dist/courtside.mjs setup
```

This creates `~/.courtside/config.yaml` and the program `~/.courtside/bin/courtside`. The examples below write `courtside` for that path. Run `setup` again after updating the plugin. It keeps your config.

## Set up a project

1. Add the project to `~/.courtside/config.yaml`:

   ```yaml
   language: en            # vi | en
   ai_plan: small          # small | medium | large
   limits:
     active_projects: 2
     running_tasks: auto
     review_queue: 3
     heavy_jobs: auto
     min_free_memory_percent: auto
     fouls_before_stop: 2
     stale_hours: 24
   projects:
     - id: shop-app
       name: Shop App
       code: SHOP          # 2–4 capital letters
       repo: acme/shop-app
       path: ~/code/shop-app
       stack: flutter      # flutter | web | backend | other
       priority: 1         # smaller runs first
       active: true
   ```

   Set `ai_plan` to what your AI account allows, for example Claude Pro, Max 5x or Max 20x. Courtside does not look it up, because that would mean reading your AI login. See [Limits](#limits).

2. Run `courtside init shop-app`. It lists the labels and files it will add and asks before doing anything. It never commits.
3. Commit the new files in `.github/ISSUE_TEMPLATE/` and `.courtside/rules/`.
4. Run `courtside doctor` to check that everything is in place.

## Use it

In Claude Code:

| Skill | What it does |
|---|---|
| `/courtside:plan <project-id> <goal>` | Splits a goal into small tasks, shows you the plan, and creates the issues once you agree |
| `/courtside:standup` | What needs you, what is running, what was finished, which projects are idle |
| `/courtside:next` | What to handle first and which tasks to run next |

In a terminal:

| Command | What it does |
|---|---|
| `courtside ui [--port 4455] [--no-open]` | Open the board in your browser |
| `courtside next` | What to handle first and which tasks to run next |
| `courtside tasks [--project <id>]` | Tasks of every project |
| `courtside task check <ref>` | Does the task qualify for Ready? |
| `courtside task create …` | Create a task in Backlog |
| `courtside task move <ref> backlog\|ready\|doing\|blocked [--reason <text>]` | Change its status |
| `courtside task review <ref> pass\|changes --note <text>` | Record a review on the newest commit |
| `courtside standup [--since 24h]` | Summary of all projects |
| `courtside run -- <command>` | Run a heavy job in turn |
| `courtside locks` | Who is running and who is waiting |
| `courtside sync` | Copy reviews from agent-orchestrator (see below) |

`<ref>` is `project-id#12` or `owner/repo#12`. Commands that read accept `--json`. Exit codes: `0` fine, `1` error, `2` wrong usage, `3` the task does not qualify, `75` busy. `run` returns the exit code of your command.

## How a task moves

An issue is a Courtside task when it has a `cs:` status label. Issues without one are ignored.

| Status | When |
|---|---|
| Backlog, Ready, Blocked | Its label: `cs:backlog`, `cs:ready`, `cs:blocked` |
| Doing | `cs:doing`, or a linked draft pull request |
| Review | A linked pull request is open. It must say `Closes #12` and target the default branch |
| Done | The issue was closed as completed |

A **foul** is a commit on which checks failed or changes were requested. After `fouls_before_stop` fouls, a task that still fails is listed under "Needs you", so an agent does not keep trying forever.

Reviews are stored as a commit status named `courtside/review`. A new commit therefore always needs a new review.

## The board

`courtside ui` opens three pages: the court (what is happening now), the board (every task by status) and the season (one line per project). Click a task for its details, to answer a question, to change its priority or status, or to copy an assignment you can paste into an agent. On the board you can also drag cards, or use their menu with the keyboard.

It follows your system's light or dark theme and refreshes every minute while the page is visible. When GitHub cannot be reached, it keeps showing the last data, says how old it is, and locks changes.

| Board | Task |
|---|---|
| ![Tasks by status](docs/screenshots/board-desktop-light.png) | ![A blocked task with its question](docs/screenshots/task-desktop-light.png) |

## Limits

`auto` is worked out again on every run from the memory and cores of the machine it runs on, so the same config fits a small laptop and a large workstation. `courtside doctor` shows the numbers in use.

| Limit | `auto` means |
|---|---|
| `running_tasks` | One agent for every 4 GB, after 4 GB for everything else, but at most 1, 3 or 5 for a `small`, `medium` or `large` `ai_plan` |
| `heavy_jobs` | One build for every 16 GB and 4 cores |
| `min_free_memory_percent` | About 3 GB, as a share of the memory (5–40%) |

These are starting points. Write a number instead of `auto` when you know better. Whatever the limits say, a heavy job starts only when the system reports enough free memory.

## agent-orchestrator (experimental)

Courtside can read sessions and reviews from [agent-orchestrator](https://github.com/OrchestratorInc/agent-orchestrator) (AO). **This was written from the source code of AO v0.16.2 and tested with a stand-in. It has never run against the real AO.** It is off by default, and everything else works without AO.

To try it, set this in the config:

```yaml
ao:
  enabled: true
```

- The board shows which agent works on a task. An agent that waits for an answer appears under "Needs you".
- `courtside sync` copies finished AO reviews to GitHub as `courtside/review`, on the exact commit that was reviewed. It never replaces a result. While the board is open, this also happens after every refresh.

## Safety

What Courtside reads on your computer:

- its own folder `~/.courtside`, and whether the project folders in your config exist (`init` also adds its files there);
- total and free memory, the number of cores, and whether the processes in its own queue are still alive.

It does not read your source code, your AI account, or any password or token, and it has no telemetry. It talks to GitHub through `gh`, and to nothing else unless you turn on agent-orchestrator.


- Courtside writes only to repositories in your config, and it uses your `gh` login. It never reads or stores a token.
- Issue text becomes instructions for agents, so a task by someone outside the project cannot become Ready.
- Nothing ever merges for you.
- The board listens on `127.0.0.1` only. Changes need a random token that is new on every start, so other websites cannot make them.
- Other accounts on the same computer can open the board while it runs, because `127.0.0.1` is shared. Do not run it on a computer you share with people you do not trust.
- Text from issues is shown as text. HTML in it is never run.

## Development

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run build      # updates plugin/dist, which is committed
npm run test:ui    # needs `npx playwright install chromium` once
```

`plugin/dist` is part of the plugin, so commit it together with your change. To renew the pictures, run `UPDATE_SCREENSHOTS=1 npx playwright test look`. Tests use a fake `gh`, a fake `ao` and a temporary `COURTSIDE_HOME`. They never touch the network or your real config.

The specification is in [docs/SPEC.md](docs/SPEC.md) (Vietnamese).

## License

[MIT](LICENSE). Bundled third-party software is listed in [plugin/dist/THIRD_PARTY_NOTICES.md](plugin/dist/THIRD_PARTY_NOTICES.md).
