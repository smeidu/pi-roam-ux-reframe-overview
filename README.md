# UX-reframe · Overview

A project home for [Pi Roam](https://docs.earendil.com/pi/latest/roam). See the current decision, pick up a session, and review work from Pi without treating a draft as a finished task.

Part of the **[UX-reframe plugin collection](https://github.com/search?q=user%3Asmeidu+topic%3Api-roam-ux-reframe&type=repositories)**. Overview works on its own or alongside [UX-reframe · UI Themes](https://github.com/smeidu/pi-roam-ux-reframe-themes). It uses Pi Roam’s own interface fonts, theme colors and project menu. No theme switch required.

![Overview showing a pinned decision, a draft ready for review, personal activity and a shared board](docs/overview.png)

*An isolated Pi Roam test project with fictional content. New boards start empty.* [See the same board in smeidu’s choice.](docs/overview-ember.webp)

## Install

In **Plugins → Add plugin**, enter this Git source, review it and apply the change:

```text
git:github.com/smeidu/pi-roam-ux-reframe-overview@main
```

A Pi owner installs plugins. The `main` branch lets Pi Roam check for updates. Approve an available update in **Plugins**. For a fixed release instead, use `git:github.com/smeidu/pi-roam-ux-reframe-overview@v0.4.1`. Tested with Pi Roam **1.12.0** and the built-in Coding, Sessions, Agent harness, Pane layout and Workspaces plugins. The plugin identifier is `smeidu.reframe.overview`. The package is distributed through GitHub, not npm.

Already following `main`? Check for updates before adding a source. Do not install a second copy. If your source is pinned to an earlier release, remove the **plugin source** in Plugins, then add the source above. Do not delete the board. Your existing boards stay in their projects; the internal plugin ID is unchanged.

## Use it

1. In Coding, click a project name, choose **Overview** under the expanded project, or use **⋯ → Overview**. All three open the project pane, keeping the sidebar on desktop and the drawer on phones. A project with no board still has Overview. The folder icon folds and unfolds the tree.
2. The **Overview** tab uses the same window header as Chat. **+** beside the tab opens Pi Roam’s New menu for that project. **New Session** beside the project name opens its composer. Both follow your permissions. You can already follow the project’s visible sessions and their live status.
3. Choose **Create shared board** when you want to share work. The default board is part of the same Overview row. Use **Board settings** for sharing and management. Separately named boards keep their own links. Editors can choose **Pin decision** beside **New Session** and optionally link a source. The decision panel appears only while a decision is pinned. To unpin, choose **Edit**, clear the text and save. Source links don’t grant anyone session access.
4. Type directly in **What should be done?** The first line is the title. **Shift + Enter** adds a description. Choose **Assign to**, or keep **Me**. Press **Enter** to add your task, offer it to a person or preview an agent message. **+ Details** reveals due date, a web link and board notes.
5. **Needs you** appears only when there’s something to act on: questions, drafts, handover offers, reviews, unsent messages, failed sessions or due work. Expand it to open the relevant task. **Mine only** includes delegated work you review and incoming offers.
6. The board has **To do → Working → Review → Done**. **Start** moves your own task to Working without contacting an agent. Drag cards or open a card to move it. **List** keeps the checklist. On phones, tap or swipe between columns. [Phone preview](docs/phone.png)
7. Expand **Sessions** or **Project activity** below the board. **Mark all seen** updates your personal board mark, not other readers’ marks or any session’s unread status. Activity keeps the last 40 board changes.

## Assign a task

- **Me** creates a task you own. You can edit it, move it between stages or use the checklist.
- **Project agents** lists visible sessions in this project, not a list of models. Choose a session. The lines after the title become the instructions. **Review message** previews the title, instructions and reply routing before any task is created. **Create task & send** saves the task first, then sends the message as you. The separate board notes, attached link and due date stay on the board. If delivery is uncertain, check the session before retrying from the saved task.
- **Save without sending** keeps an agent task in **To do**. Reopen it to send later or close the brief. Sending moves it to **Working**. Questions appear as **Needs input**; a returned draft moves to **Review**. Saving it does not mark the task done. You remain the reviewer and decide when it’s done.
- **People** lists others who chose **Make me available for handovers** on this board. **Offer task** creates a task and an offer together. You stay responsible until the recipient accepts. They can decline, or you can withdraw.

[See the inline composer](docs/assignment.png) · [Review before sending](docs/assignment-review.png)

## Ask Pi on an existing task

Open a task you own, choose a session and describe the requested work, sources and limits. **Prepare message** records a shared brief without sending it. Check **Exact message** before choosing **Send**. This sends your instructions and reply routing information to the session’s main conversation as you. It does not automatically attach the rest of the board or copy transcripts.

The agent can use `smeidu__reframe__overview__board__reply` once per turn to return a question or draft. Answer a question or request a revision with another explicit send. **Save draft to task** stores the text; it does not publish it, hand it over, or mark the task done. If the model doesn’t call the tool, check the session. **Close brief** rejects later replies; use Pi Roam’s session controls to stop actual work. Closing or discarding a brief doesn’t retract messages or undo actions.

**Review the audience before sending.** A session may have a different audience from the board. Briefs and replies are shared content, not private conversation. A prompt is not a sandbox: the session keeps its normal tools, context, model access and costs.

## Access and storage

- Board permissions use Pi Roam’s ticks. By default people with Viewer can read, Participant can manage their own tasks and offers, and Editor can also pin decisions and recover abandoned tasks. Recovery transfers the task to the editor and closes open briefs and offers.
- Sending requires session Send access. The worker’s reply tick grants no board read or task editing through this plugin. The server matches the calling session, task and outstanding request. Identity comes from Pi Roam, not a name entered in a form.
- Anyone with board Read can see board content, including names, session references, notes, brief text and saved drafts. To change access use Pi Roam’s sharing controls. The handover list is opt-in, not a permissions directory.
- Each board is stored on the Pi, with up to 100 tasks and 100 handover volunteers. Removing a completed task also removes its saved draft; earlier activity labels can remain in the history. Deleting the thing removes its board data. No analytics, external assets or separate service.

## Development

Node 26.15.1 or later and Chrome/Chromium:

```sh
npm ci --ignore-scripts
npm run check
npm test
```

**Coding integration.** The plugin replaces the `HostedView` component token to show Overview instead of Coding’s default project composer. It uses the host’s view order for other targets. Another plugin replacing that token or the project’s `CodingRailRows` entry can conflict. Pi Roam 1.12 has no child-row slot, so the project line mounts a link into its own expanded Coding list. A custom rail with different markup may omit the shortcut. No project data is created by navigation.

The tests use disposable Pi Roam instances, an isolated browser and a simulated model. They exercise project navigation, the phone drawer, session and document creation, board storage, access checks, handovers, agent tool and review flow. Set `OVERVIEW_SHOTS` to a directory to save test screenshots. `REFRAME_COMPANION` optionally names a trusted local UX-reframe plugin folder for a compatibility run.

The board-first layout and the separation of task stages from agent activity were inspired by Armin Ronacher’s [Kanbanestrator design](https://github.com/mitsuhiko/pi-kanban-orchestrator/blob/main/docs/DESIGN.md). Overview uses existing project sessions, without requiring Git or starting an agent when a card moves.

Independent community plugin by [smeidu](https://github.com/smeidu).

## License

Code and artwork: [MIT](LICENSE).
