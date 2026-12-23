"""Telegram alerts for every finished GitHub Actions run, across ALL your repos.

Runs every ~10 minutes (see .github/workflows/notify.yml). New repos are picked
up automatically. What was already announced is remembered in a repository
variable (NOTIFY_STATE), so nothing is committed and nothing is sent twice.

Secrets:  NOTIFY_GH_TOKEN, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
Optional variables:
  NOTIFY_ONLY_FAILURES = "true"     only tell me when something fails
  NOTIFY_SKIP = "pages-build-deployment,Other name"   workflow names to ignore
"""
import datetime as dt
import html
import json
import os
import sys

import requests

API = "https://api.github.com"
SELF_NAME = "Notify updates"
QUIET_WHEN_OK = {"portfolio launch"}  # hourly helper: it sends its own messages, so only failures are announced
ICON = {"success": "✅", "failure": "❌", "cancelled": "⏹", "timed_out": "⏱", "skipped": "⏭",
        "action_required": "⚠️", "startup_failure": "❌", "neutral": "ℹ️"}


def gh(method, path, token, **kw):
    r = requests.request(method, f"{API}{path}", headers={
        "Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"}, timeout=30, **kw)
    return r


def load_state(token, repo):
    r = gh("GET", f"/repos/{repo}/actions/variables/NOTIFY_STATE", token)
    if r.status_code == 200:
        try:
            return json.loads(r.json()["value"]), True
        except (ValueError, KeyError):
            pass
    return None, r.status_code == 200


def save_state(token, repo, state, exists):
    body = {"name": "NOTIFY_STATE", "value": json.dumps(state, separators=(",", ":"))}
    if exists:
        r = gh("PATCH", f"/repos/{repo}/actions/variables/NOTIFY_STATE", token, json=body)
    else:
        r = gh("POST", f"/repos/{repo}/actions/variables", token, json=body)
    if r.status_code >= 300:
        print(f"::warning::Could not save NOTIFY_STATE ({r.status_code}). Give the token 'Variables: Read and write'. {r.text[:200]}")


def telegram(bot, chat, text):
    r = requests.post(f"https://api.telegram.org/bot{bot}/sendMessage", json={
        "chat_id": chat, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}, timeout=30)
    if not r.ok:
        print(f"::warning::Telegram error {r.status_code}: {r.text[:200]}")
    return r.ok


def duration(run):
    try:
        a = dt.datetime.fromisoformat(run["run_started_at"].replace("Z", "+00:00"))
        b = dt.datetime.fromisoformat(run["updated_at"].replace("Z", "+00:00"))
        s = int((b - a).total_seconds())
        return f"{s // 60}m {s % 60}s" if s >= 60 else f"{s}s"
    except (KeyError, TypeError, ValueError):
        return ""


def message(repo_name, run):
    icon = ICON.get(run.get("conclusion") or "", "🔔")
    when = dt.datetime.fromisoformat(run["updated_at"].replace("Z", "+00:00")) + dt.timedelta(hours=6)
    return (f"{icon} <b>{html.escape(repo_name)}</b>\n"
            f"{html.escape(run.get('name') or 'workflow')} · {html.escape(run.get('conclusion') or run.get('status', ''))}\n"
            f"🕒 {when:%d %b, %I:%M %p} · ⏱ {duration(run)} · {html.escape(run.get('event', ''))}\n"
            f"<a href=\"{run['html_url']}\">Open run</a>")


def main():
    token = os.getenv("NOTIFY_GH_TOKEN", "").strip()
    bot = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    here = os.getenv("GITHUB_REPOSITORY", "")
    if not (token and bot and chat):
        print("Notifications not set up yet (NOTIFY_GH_TOKEN / TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID). Skipping.")
        return 0
    only_fail = os.getenv("NOTIFY_ONLY_FAILURES", "").lower() == "true"
    skip = {s.strip().lower() for s in os.getenv("NOTIFY_SKIP", "").split(",") if s.strip()} | {SELF_NAME.lower()}

    state, exists = load_state(token, here)
    now = dt.datetime.now(dt.timezone.utc)
    first_run = state is None
    state = state or {"seen": [], "repos": [], "since": now.isoformat()}
    seen = set(state.get("seen", []))
    since = dt.datetime.fromisoformat(state.get("since", now.isoformat())) - dt.timedelta(hours=3)

    r = gh("GET", "/user/repos?affiliation=owner,collaborator&sort=pushed&per_page=100", token)
    if r.status_code == 401:
        print("::error::NOTIFY_GH_TOKEN is invalid or expired.")
        return 1
    repos = r.json() if r.ok else []
    known = set(state.get("repos", []))
    sent = 0
    if first_run:
        telegram(bot, chat, "🔔 <b>Notifications are on.</b>\nYou'll get a message here whenever a GitHub Actions run finishes in any of your repos.")

    for repo in repos:
        name = repo["full_name"]
        if not first_run and known and name not in known:
            telegram(bot, chat, f"🆕 New repo: <b>{html.escape(repo['name'])}</b>\n<a href=\"{repo['html_url']}\">Open</a>")
            sent += 1
        q = since.strftime("%Y-%m-%dT%H:%M:%SZ")
        rr = gh("GET", f"/repos/{name}/actions/runs?per_page=30&created=>={q}", token)
        if not rr.ok:
            continue
        for run in sorted(rr.json().get("workflow_runs", []), key=lambda x: x["updated_at"]):
            rid = run["id"]
            if run.get("status") != "completed" or rid in seen:
                continue
            seen.add(rid)
            if first_run or (run.get("name") or "").lower() in skip:
                continue
            quiet = (run.get("name") or "").lower() in QUIET_WHEN_OK
            if (only_fail or quiet) and run.get("conclusion") in ("success", "skipped"):
                continue
            if telegram(bot, chat, message(repo["name"], run)):
                sent += 1

    state = {"since": now.isoformat(), "repos": [x["full_name"] for x in repos], "seen": sorted(seen)[-1000:]}
    save_state(token, here, state, exists)
    print(f"Checked {len(repos)} repos, sent {sent} notification(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
