# Connect another task tool

A connector is a small program on your computer. It asks your tool for tasks and prints them as JSON. Courtside runs it and shows the result under "Tasks from other tools". You can write it in any language.

Before you connect a tool at work, check that you may read its tasks with a program of your own. When you approve a session, the text of that task goes to your AI provider.

## Set it up

1. Copy [examples/connector.mjs](../examples/connector.mjs) to a place of your own, for example `~/bin/my-connector`. Change the three marked places and make it executable with `chmod +x`.
2. Add it to `~/.courtside/config.yaml`:

   ```yaml
   sources:
     - id: tracker             # a–z, 0–9 and -
       name: Our tracker
       command: ~/bin/my-connector
       project: shop-app       # optional: for tasks that name no project
   ```

3. Try it with `courtside sources`. It prints the tasks, or the reason why there are none.

## What it prints

A list, or an object with a list in `tasks`:

```json
[
  {
    "id": "AB-12",
    "title": "Totals are wrong after a refund",
    "body": "Steps to see it: …",
    "status": "In progress",
    "done": false,
    "url": "https://tracker.example.com/AB-12",
    "project": "shop-app"
  }
]
```

| Field | Meaning |
|---|---|
| `id`, `title` | Required. The id must be unique within the connector |
| `body` | What to do. The agent gets it after you approve |
| `status` | Shown as it is |
| `done` | `true` leaves the task out |
| `url` | Only `http` and `https` links are kept |
| `project` | The `id` of a project in your config. Without it, you choose the project when you prepare a session |

Entries without an id or a title are left out and counted.

## Rules

- The path in `command` is started directly, without a shell and without arguments.
- It has 30 seconds. Print errors to stderr and end with an exit code other than 0. Courtside shows the last line of stderr, so never print a key there.
- Courtside runs it at most every 5 minutes while the page is visible, and when you press "Refresh".
- If it fails, the tasks from the last time stay on the page, together with the error.
- Courtside only reads. It never changes a task in your tool.
- Keys belong in your keychain or in the environment, not in the connector and not in the config. Courtside never asks for them.
