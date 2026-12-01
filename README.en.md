# ZeroDay Camp

**English** | [简体中文](README.md)

> Playtest **v0.1-playtest** · A story-driven white-hat hacking training game.

ZeroDay Camp is a local, isolated training game. You play a rookie trainee and complete 9 missions on a real Debian VM through a browser-based SSH terminal. Every mission is judged deterministically; every knowledge card points back to a textbook page.

## What is included

- 7 chapters: prologue + 6 chapters + finale
- 9 missions, 20 knowledge cards
- Real Linux tasks: files & permissions, logs & pipes, Python debugging, C compilation & memory bugs, binary search boundaries, security hardening, evidence chains
- Browser UI: mission panel, real SSH terminal, three-level hints, knowledge cards, XP/rank, graduation screen
- Full playthrough video: [docs/assets/full-playthrough.mp4](docs/assets/full-playthrough.mp4) (116 s, 1280×720)

## Quick start

Requirements:

- Python 3
- **Option A (full real VM):** a preconfigured VirtualBox VM named <code>ZERODAY-target</code> (SSH <code>127.0.0.1:2222</code>, user <code>cadet</code>); the VM image is not included.
- **Option B (Docker, no VirtualBox):** install Docker Desktop and double-click <code>start-docker.bat</code>; it builds a Debian target container and maps port 2222.
- **Option C (no VM):** open the page and click **Demo mode** in the terminal header; only the prologue is playable in a simulated terminal.

The in-game language can be switched with **EN / 中文** in the top-right; English covers the UI, all 9 missions, and all 20 knowledge cards (playtest-quality translation).

~~~powershell
# from the project directory
python -X utf8 server/app.py
# or double-click start.bat
~~~

Open http://127.0.0.1:8766 and wait until the status shows **SSH connected**.

If you need to rebuild the VM, see the Chinese docs under [docs/](docs/).

## Controls

- **Tab**: complete commands / file paths
- **Up / Down**: command history
- **Ctrl+V / right-click / middle-click**: paste
- **Ctrl+Shift+C** (or Ctrl+C with a selection): copy
- Type <code>submit FLAG{...}</code> to submit a flag
- Stuck? Click **Hint** for three-level hints

### Playtest feedback

- Story: [Story feedback](https://github.com/spxzy-si/zeroday-camp/issues/new?template=story_feedback.md)
- Technical: [Technical feedback](https://github.com/spxzy-si/zeroday-camp/issues/new?template=tech_feedback.md)
- Guide: [docs/反馈指南.md](docs/反馈指南.md)

## Feedback and maintenance

- Public playtest repo: https://github.com/spxzy-si/zeroday-camp
- Issues: https://github.com/spxzy-si/zeroday-camp/issues
- Maintenance flow: [docs/维护流程.md](docs/维护流程.md) — issue → triage → decision proposal → owner approval → batch changes → release

## Known limits

- Content density is still a skeleton: 9 missions, not the full 4–6 missions per chapter from the design doc.
- AI mentor, knowledge-base integration, and the side-story DLC are not connected yet.
- The VM image is not distributed with the repo; the current target is a preconfigured clone.
- Judging covers command output, file permissions/content, answers, and flags; unusual inputs may still slip through.

## Repository layout

~~~
content/   missions and knowledge cards
server/    HTTP + WebSocket + SSH + judging + VM provisioning
web/       browser front-end (xterm.js)
docs/      design docs, playtest guide, release notes, maintenance flow
tools/     content validator
~~~

## License

No license has been declared yet. Please open an issue before redistributing.
