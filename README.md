# Reframe · Overview

A project view for [Pi Roam](https://docs.earendil.com/pi/latest/roam). See the current decision, pick up a session, and review work from Pi without treating a draft as a finished task.

Part of the **[Reframe plugin collection](https://github.com/search?q=user%3Asmeidu+topic%3Api-roam-reframe&type=repositories)**. Overview installs independently of the appearance and usage plugin. It uses Pi Roam’s own interface fonts, theme colors and project menu. No theme switch required.

![Overview showing a pinned decision, a draft ready for review, personal activity and a shared board](docs/overview.png)

*An isolated Pi Roam test project with fictional content. New boards start empty.*

## Install

In **Plugins → Add plugin**, enter this Git source, review it and apply the change:

```text
git:github.com/smeidu/pi-roam-reframe-overview@v0.1.0
```

A Pi owner installs plugins. This source pins the release. Tested with Pi Roam **1.12.0** and the built-in Coding, Sessions and Agent harness plugins. The plugin identifier is `smeidu.reframe.overview`. The package is distributed through GitHub, not npm.

## Use it

1. In Coding, open the **⋯** menu beside a project and choose **Overview**. The project still opens normally when you click its name. You can already follow visible sessions and their live status. Only direct sessions of the current project are listed.
2. Choose **Create shared board**. This creates a Pi Roam thing in that project. An editor can pin a decision, optionally linking its source. Source links don’t grant anyone session access.
3. **Add task** creates work you own. Include notes and a due date. Use the board, the checklist, or open a task to change its stage. **Mine only** includes incoming offers. To receive a task, choose **Make me available for handovers** first. The current owner stays responsible until you accept.
4. **Since you left** shows recent board changes by other people and Pi. **Mark all seen** updates your personal board mark, not other readers’ marks or any session’s unread status. Open **All activity** for the last 40 board changes.

## Ask Pi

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

The tests use disposable Pi Roam instances, an isolated browser and a simulated model. They exercise the real project menu, board storage, access checks, handovers, agent tool and review flow. Set `OVERVIEW_SHOTS` to a directory to save test screenshots. `REFRAME_COMPANION` optionally names a trusted local Reframe plugin folder for a compatibility run.

Independent community plugin by [smeidu](https://github.com/smeidu).
