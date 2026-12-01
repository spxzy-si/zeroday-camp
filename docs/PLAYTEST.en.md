# ZeroDay Camp · Playtest Guide

Version: v0.1-playtest | 2026-12-01
A story-driven white-hat hacking training game with a real Linux terminal.

## What this is

You play a rookie trainee and complete 9 missions on a local Debian VM. Every task runs in a real SSH terminal; objectives tick automatically. Find the flag and type submit to finish. Complete everything to see the graduation screen.

## Before you start

- The VM is prepared by the publisher: VirtualBox VM <code>ZERODAY-target</code>, SSH <code>127.0.0.1:2222</code>.
- You need Python 3 and a browser.
- The repository does not include the VM image; rebuilding the VM is documented in the Chinese docs.

## Launch

1. Double-click <code>start.bat</code>, or run:

~~~powershell
python -X utf8 server/app.py
~~~

2. Open http://127.0.0.1:8766
3. Wait until the status shows **SSH connected**.

## How to play

- Pick a mission on the left; the middle is a real SSH terminal; the right shows the brief and knowledge cards.
- A flag looks like <code>FLAG{...}</code>. Submit it with:

~~~text
submit FLAG{...}
~~~

- Stuck? Click **Hint** for three levels: direction → concept → near-answer.
- Terminal shortcuts: Tab completion, Up/Down history, Ctrl+V / right-click / middle-click paste, Ctrl+Shift+C copy.
- Broken state? Click **Reset VM** and wait about 30 seconds.

## First 5 minutes

Type:

~~~text
ls
cat README.first
whoami
~~~

The flag is inside <code>README.first</code>; find it yourself, then submit. Completing the prologue unlocks Chapter 1, “Ghost Account”.

## Limits of this playtest

- 9 missions / 20 knowledge cards / 7 chapters; the main line is complete, but content density is still a skeleton.
- AI mentor, knowledge-base integration, and the side-story DLC are not connected yet.
- Judging covers command output, file permissions/content, answers, and flags; unusual inputs may still slip through.

## Feedback

Open an issue at https://github.com/spxzy-si/zeroday-camp/issues using one of the templates: Bug report / Feature request / Stuck.

Maintenance flow: issue → triage → decision proposal → owner approval → batch changes → release.

## Troubleshooting

- “Connection lost”: refresh the page; if it persists, click **Reset VM**.
- Terminal silent after reset: wait ~30 seconds and confirm the status shows **SSH connected**.
- Right-click paste does nothing: the browser may block clipboard access; use Ctrl+V or the **Paste** button.
- Do not use an external SSH client for missions; judging happens in the game page.
