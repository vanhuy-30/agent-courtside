# Courtside

Manage several projects and a small team of AI coding agents from one place.

Courtside keeps every task as a GitHub issue, works out its real state from pull requests, checks and reviews, and tells you what needs you next. It also makes heavy jobs such as mobile builds take turns, so that three agents do not bring a 16 GB laptop to its knees.

- **One board for all projects.** GitHub issues and pull requests are the only source of truth. Nothing is stored twice.
- **Small, checkable tasks.** A task is Ready only when it has a goal, a scope, a definition of done and commands that prove it.
- **You stay the coach.** Agents write and review code. Only you merge.
- **Heavy jobs take turns.** `courtside run -- <command>` waits for its turn and for enough free memory.

Runs on macOS and Linux. Windows is not supported yet.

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
   limits:
     active_projects: 2
     running_tasks: 3
     review_queue: 3
     heavy_jobs: 1
     min_free_memory_percent: 20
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

2. Run `courtside init shop-app`. It lists the labels and files it will add and asks before doing anything. It never commits.
3. Commit the new files in `.github/ISSUE_TEMPLATE/` and `.courtside/rules/`.
4. Run `courtside doctor` to check that everything is in place.

## Use it

In Claude Code:

| Skill | What it does |
|---|---|
| `/courtside:plan <project-id> <goal>` | Splits a goal into small tasks, shows you the plan, and creates the issues once you agree |
| `/courtside:standup` | What needs you, what is running, what was finished, which projects are idle |

In a terminal:

| Command | What it does |
|---|---|
| `courtside tasks [--project <id>]` | Tasks of every project |
| `courtside task check <ref>` | Does the task qualify for Ready? |
| `courtside task create …` | Create a task in Backlog |
| `courtside task move <ref> backlog\|ready\|doing\|blocked [--reason <text>]` | Change its status |
| `courtside task review <ref> pass\|changes --note <text>` | Record a review on the newest commit |
| `courtside standup [--since 24h]` | Summary of all projects |
| `courtside run -- <command>` | Run a heavy job in turn |
| `courtside locks` | Who is running and who is waiting |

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

## Safety

- Courtside writes only to repositories in your config, and it uses your `gh` login. It never reads or stores a token.
- Issue text becomes instructions for agents, so a task by someone outside the project cannot become Ready.
- Nothing ever merges for you.

## Development

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run build      # updates plugin/dist, which is committed
```

`plugin/dist` is part of the plugin, so commit it together with your change. Tests use a fake `gh` and a temporary `COURTSIDE_HOME`. They never touch the network or your real config.

The specification is in [docs/SPEC.md](docs/SPEC.md) (Vietnamese).

## License

[MIT](LICENSE). Bundled third-party software is listed in [plugin/dist/THIRD_PARTY_NOTICES.md](plugin/dist/THIRD_PARTY_NOTICES.md).
