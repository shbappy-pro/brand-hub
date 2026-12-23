"""Portfolio launch helper for Brand Hub.

Runs every hour (see .github/workflows/portfolio.yml) and when the app asks.
It reads docs/portfolio/plan.json and does two jobs:

1. Reminder. When a project's date and time arrive (Dhaka time), it sends one
   Telegram message with everything needed to publish it on Behance (and
   Dribbble for websites): the draft link, title, tags, categories and
   description, ready to tap-and-copy. Behance and Dribbble have no public
   posting API, so this last click stays with you. A project that is still
   not published gets one reminder a day.

   Without Telegram set up, the reminder is a GitHub issue in this repo
   (GitHub emails it to you and the app shows it on Home); it closes itself
   once the project is marked published.

2. Social. Your autopost repo reads this public plan by itself: at its next
   LinkedIn slot it posts each newly published project with the Behance cover
   and shares it to the Facebook Page / Instagram you turned on. This job only
   reads the autopost history and marks the project "posted".

Needs no personal token: it uses the workflow's own GITHUB_TOKEN.
Optional secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (same as Notify).
Optional variable: AUTOPOST_REPO = owner/repo of the autopost (default
<owner>/linkedin-autopost).
"""
import base64
import datetime as dt
import html
import json
import os
import re
import sys

import requests

API = "https://api.github.com"
PLAN = "docs/portfolio/plan.json"
DHAKA = dt.timezone(dt.timedelta(hours=6))


def gh(method, path, **kw):
    r = requests.request(method, f"{API}{path}", headers={
        "Authorization": f"Bearer {os.environ['GITHUB_TOKEN'].strip()}",
        "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}, timeout=40, **kw)
    return r


def read_json(repo, path):
    r = gh("GET", f"/repos/{repo}/contents/{path}")
    r.raise_for_status()
    j = r.json()
    return json.loads(base64.b64decode(j["content"]).decode("utf-8")), j["sha"]


def put(repo, path, data: bytes, message, sha=None):
    body = {"message": message, "content": base64.b64encode(data).decode()}
    if sha:
        body["sha"] = sha
    return gh("PUT", f"/repos/{repo}/contents/{path}", json=body)




def telegram(text):
    bot, chat = os.getenv("TELEGRAM_BOT_TOKEN", "").strip(), os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not bot or not chat:
        return None  # not set up: caller falls back to a GitHub issue
    r = requests.post(f"https://api.telegram.org/bot{bot}/sendMessage", json={
        "chat_id": chat, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}, timeout=30)
    if not r.ok:
        print(f"::warning::Telegram error {r.status_code}: {r.text[:300]}")
    return r.ok


e = lambda s: html.escape(str(s or ""), quote=False)




def app_url(repo):
    owner, name = repo.split("/")
    return f"https://{owner.lower()}.github.io/{name}/?v=portfolio"


def reminder_text(it, plan, repo, overdue_days):
    c = it["copy"]
    draft = f"https://www.behance.net/portfolio/editor?project_id={it['behance_draft']}"
    head = "🚀 <b>আজকের portfolio publish</b>" if overdue_days == 0 else f"⏰ <b>এখনো বাকি ({overdue_days} দিন পেছনে)</b>"
    lines = [head, f"<b>#{it['n']} · {e(it['title'])}</b>", "",
             f"১. Behance draft খুলুন: {e(draft)}",
             "   (Continue চাপলে publish ঘর আসবে। নিচের লেখায় চাপ দিলেই কপি হবে)",
             f"<b>Title:</b> <code>{e(c['behance_title'])}</code>",
             f"<b>Tags:</b> <code>{e(c['behance_tags'])}</code>",
             f"<b>Categories:</b> {e(c['categories'])}",
             f"<b>Tools:</b> {e(c['tools'])}",
             f"<b>Description:</b>\n<code>{e(c['behance_description'])}</code>"]
    step = 2
    if "dribbble" in it.get("where", []):
        lines += ["", f"{step}. Dribbble: https://dribbble.com/uploads/new",
                  f"<b>Title:</b> <code>{e(c['dribbble_title'])}</code>",
                  f"<b>Tags:</b> <code>{e(c['dribbble_tags'])}</code>",
                  f"ছবি: Figma, {e(it.get('figma', ''))} (1600px চওড়া, JPG)"]
        step += 1
    lines += ["", f"{step}. Publish হলে Brand Hub-এ <b>Published</b> চাপুন আর Behance লিংক দিন। "
              "LinkedIn আর Facebook/Instagram পোস্ট এরপর নিজে নিজে যাবে।", e(app_url(repo))]
    return "\n".join(lines)






def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    auto = os.getenv("AUTOPOST_REPO", "").strip() or f"{repo.split('/')[0]}/linkedin-autopost"
    reason = os.getenv("REASON", "schedule")
    plan, sha = read_json(repo, PLAN)
    now = dt.datetime.now(DHAKA)
    today = now.date().isoformat()
    changes = {}  # n -> dict of top-level fields to set
    notes = []

    # 1) social: the autopost posts published projects itself; here we only read its history
    try:
        hist = requests.get(f"https://raw.githubusercontent.com/{auto}/main/data/history.json", timeout=30).json()
    except Exception:  # noqa: BLE001
        hist = []
    posted = {h.get("topic", "").split(" ")[0]: h for h in hist if h.get("pillar") == "portfolio"}
    for it in plan["items"]:
        h = posted.get(f"pf-{it['n']:02d}")
        soc = dict(it.get("social") or {})
        if h and soc.get("linkedin") != "posted":
            soc.update(linkedin="posted", posted_on=h.get("date", today), facebook=bool(h.get("facebook_id")), instagram=bool(h.get("instagram_id")))
            changes.setdefault(it["n"], {})["social"] = soc
            notes.append(f"✅ #{it['n']} {e(it['title'])}: LinkedIn-এ পোস্ট হয়ে গেছে"
                         f"{' + Facebook' if h.get('facebook_id') else ''}{' + Instagram' if h.get('instagram_id') else ''}।")

    # close reminder issues of projects that are no longer waiting
    for it in plan["items"]:
        iss = it.get("issue")
        if iss and it.get("status") != "scheduled":
            gh("PATCH", f"/repos/{repo}/issues/{iss}", json={"state": "closed", "state_reason": "completed"})
            changes.setdefault(it["n"], {})["issue"] = None

    # 2) reminder: the earliest project whose time has come and is not published yet
    if reason != "app":
        due = []
        for it in plan["items"]:
            if it.get("status") != "scheduled":
                continue
            at = dt.datetime.fromisoformat(f"{it['date']}T{it.get('time') or plan.get('default_time', '20:30')}").replace(tzinfo=DHAKA)
            if at <= now and it.get("reminded") != today:
                # overdue ones are nudged once a day at their usual time
                if it["date"] < today and now.strftime("%H:%M") < (it.get("time") or "20:30"):
                    continue
                due.append(it)
        due.sort(key=lambda i: (i["date"], i["n"]))
        if due:
            it = due[0]
            late = (now.date() - dt.date.fromisoformat(it["date"])).days
            text = reminder_text(it, plan, repo, late)
            sent = telegram(text)
            if sent is None:  # no Telegram: a GitHub issue (you get an email + it shows on the app's Home)
                body = re.sub(r"</?(b|code)>", lambda m: "`" if "code" in m.group(0) else "**", text)
                body = html.unescape(body) + f"\n\n@{repo.split('/')[0]}"
                if it.get("issue"):
                    r = gh("POST", f"/repos/{repo}/issues/{it['issue']}/comments", json={"body": body})
                else:
                    r = gh("POST", f"/repos/{repo}/issues", json={"title": f"Publish #{it['n']}: {it['title']}", "body": body, "labels": []})
                    if r.status_code < 300:
                        changes.setdefault(it["n"], {})["issue"] = r.json()["number"]
                sent = r.status_code < 300
                if not sent:
                    print(f"::error::Could not open reminder issue ({r.status_code}): {r.text[:300]}")
            if sent:
                changes.setdefault(it["n"], {})["reminded"] = today

    if notes:
        telegram("\n".join(notes))  # (if Telegram is not set up, the app shows the status)
    if not changes:
        print("Nothing to do.")
        return 0

    for attempt in range(3):  # the app may have saved meanwhile: re-read and apply only our fields
        if attempt:
            plan, sha = read_json(repo, PLAN)
        for it in plan["items"]:
            it.update(changes.get(it["n"], {}))
        body = (json.dumps(plan, ensure_ascii=False, indent=1) + "\n").encode("utf-8")
        r = put(repo, PLAN, body, "portfolio: update status", sha)
        if r.status_code < 300:
            print("Saved:", json.dumps(changes, ensure_ascii=False))
            return 0
        print(f"Save conflict ({r.status_code}), retrying")
    print("::error::Could not save plan.json")
    return 1


if __name__ == "__main__":
    sys.exit(main())
