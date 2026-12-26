# Courtside

Manage several projects and a small team of AI coding agents from one place.

Courtside keeps every task as a GitHub issue, works out its real state from pull requests, checks and reviews, and tells you what needs you next. It also makes heavy jobs such as mobile builds take turns, so that several agents do not bring your computer to its knees.

- **Every session in view.** See all Claude Code sessions on your computer, with or without a task, and hear when one waits for you.
- **One board for all projects.** GitHub issues and pull requests are the only source of truth. Tasks from other tools join through a [connector](docs/connectors.md) of your own.
- **Small, checkable tasks.** A task is Ready only when it has a goal, a scope, a definition of done and commands that prove it. Small ones need just the goal.
- **Sessions start when you approve.** Courtside prepares the text, the tests to ask for, the model and the effort. You change what you like, then open the session.
- **Reviews are prepared.** For each pull request: what to read first, what is outside the scope, and which checks are missing.
- **You stay the coach.** Agents write and review code. Only you merge.
- **Heavy jobs take turns.** `courtside run -- <command>` waits for its turn and for enough free memory.

![The street around the court: a house for each project, its workers, and the lists of what needs you](docs/screenshots/street-desktop-light.png)

Every project has a house, and every task or session has a worker. Pull requests wait on the court. A merge is a dunk or a three-pointer, and then it is time for tea or the gym. Runs on macOS and Linux. Windows is not supported yet.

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
| `courtside sessions` | Every Claude Code session, those that wait for you first |
| `courtside pr <ref>` | The review pack of a pull request |
| `courtside sources` | Try your [connectors](docs/connectors.md) to other task tools |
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

`<ref>` is `project-id#12` or `owner/repo#12`. For `courtside pr` it may be the number of the task or of the pull request. Commands that read accept `--json`. Exit codes: `0` fine, `1` error, `2` wrong usage, `3` the task does not qualify, `75` busy. `run` returns the exit code of your command.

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

`courtside ui` opens three pages: the street (what is happening now), the board (every task by status) and the season (one line per project). Click a task for its details, to answer a question, to change its priority or status, or to copy an assignment you can paste into an agent. On the board you can also drag cards, or use their menu with the keyboard.

It follows your system's light or dark theme and refreshes every minute while the page is visible. When GitHub cannot be reached, it keeps showing the last data, says how old it is, and locks changes.

The street shows real data only, and the lists below it say the same in words:

- Drag to look around, scroll or pinch to come closer, and click a worker to open the task or find its session.
- A worker at a table is working, one who waves needs you, and one on the court has a pull request that waits for review or merge.
- It holds 6 houses, the busiest ones first. Whoever does not fit is counted in a corner and still in the lists.
- **Pause** or **hide** it whenever you like. It stops by itself when you cannot see it, stands still if your system asks for less motion, uses less detail on a slow machine, and is off without a graphics card.

| Board | Task |
|---|---|
| ![Tasks by status](docs/screenshots/board-desktop-light.png) | ![A blocked task with its question](docs/screenshots/task-desktop-light.png) |

## Sessions

The first page lists every Claude Code session on your computer, also those you opened yourself for something that is no task. Courtside asks Claude Code for the list (`claude agents --json`). That costs no tokens and never touches a conversation.

- **Needs you** starts with sessions that cannot go on without you: they wait for a permission or an answer, stopped because of an error, or vanished in the middle of their work.
- **Notifications** are off until you press the button. Keep the tab open. In a tab that has been hidden for a while, the browser may delay them by up to a minute.
- **Warnings** appear when two active sessions share a folder, or when two working trees of a project change the same file.
- **Reopening:** you get a command for background sessions and for sessions that vanished. For a session that is still open somewhere, you get its name to look for, because a second copy would write to the same history.

Claude Code does not say in its list that a session stopped at a usage limit. Courtside learns that from a hook in its plugin, so install the plugin and run `setup` to see it.

If the program is not found, or you do not want this, set it in the config:

```yaml
sessions:
  enabled: true
  command: /path/to/claude   # only when Courtside cannot find it
```

## Open a session

You can prepare a session from a task, from one sentence ("Give a task"), from a task of another tool, or from a pull request that deserves a second look. The draft shows the project, the size, the tests to ask for, a model and effort with the reason, and the whole text the agent will get. Change what you like, then approve. Courtside starts a background session of Claude Code in the project's folder and shows how to look inside.

- **Only you can approve, on the page.** There is no command for it, so agents cannot start other agents.
- **What you read is what runs.** If the issue changes while the draft is open, the draft does not.
- **Permissions are yours.** The session has those you set in Claude Code. Courtside never widens them.
- **Small work is quick.** A task of size S only needs a goal. The draft fills in the rest and says so. Size M needs all four sections.
- **Too many at once?** When as many sessions are at work as `running_tasks` allows, Courtside says so and lets you decide.
- **A new folder:** Claude Code asks once whether you trust a folder. Run `claude` there first.

The suggested model follows size and risk: Sonnet for small work, Opus for larger or sensitive work and for reviews. Once 5 similar tasks are finished, Courtside also uses their results: how many went through without a failed check or a requested change. It does not know what a session cost, because that would mean reading conversations.

## Review pack

Open a task with a pull request, or one of the pull requests without a task, or run `courtside pr <ref>`. You see its size, sensitive files (login, money, data, secrets, app permissions, build, dependencies), files outside the task's scope, tests, which commands from `Verify with` the pull request mentions, and a command that checks it out in a folder of its own.

It also says whether a review by a second session is worth its tokens, and gives you the text for that session. All of this comes from file names and the task. It is a hint, not a verdict, and a command that is mentioned has not necessarily passed.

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
- the list of open Claude Code sessions: name, folder, state, start time and id. Turn this off with `sessions.enabled: false`;
- through `git`, the top folder and the branch of those sessions, and the names of changed files when a project in your config has sessions in two working trees;
- what your connectors print, if you set any up;
- which session stopped because of an error, and the kind of error, if you installed the plugin;
- in the browser, the name of the graphics driver, to know whether it can draw the street. It is not stored or sent anywhere;
- total and free memory, the number of cores, and whether the processes in its own queue are still alive.

For each session you open from the page, it notes the time, project, task number, size, model, effort, session id and result in `~/.courtside/launches.json`. It does not note the title or the text.

It does not read your conversations, your source code, your AI account, or any password or token, and it has no telemetry. It talks to GitHub through `gh`, and to nothing else unless you turn on agent-orchestrator. Connectors are your programs, and what they contact is up to you. A session you open sends its text to Claude, like any other session.

- Courtside writes only to repositories in your config, and it uses your `gh` login. It never reads or stores a token.
- Issue text becomes instructions for agents, so a task by someone outside the project cannot become Ready, and no session can be opened for it.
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

`plugin/dist` is part of the plugin, so commit it together with your change. To renew the pictures, run `UPDATE_SCREENSHOTS=1 npx playwright test look`. Tests use a fake `gh`, a fake `claude`, a fake `ao` and a temporary `COURTSIDE_HOME`. They never touch the network or your real config.

The specification is in [docs/SPEC.md](docs/SPEC.md), and what v0.2 adds in [docs/v0.2/SPEC.md](docs/v0.2/SPEC.md) (both Vietnamese).

## License

[MIT](LICENSE). Bundled third-party software is listed in [plugin/dist/THIRD_PARTY_NOTICES.md](plugin/dist/THIRD_PARTY_NOTICES.md).
