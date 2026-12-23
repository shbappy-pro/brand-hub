"""Portfolio launch helper for Brand Hub.

Runs every hour (see .github/workflows/portfolio.yml) and when the app asks.
It reads docs/portfolio/plan.json and does two jobs:

1. Reminder. When a project's date and time arrive (Dhaka time), it sends one
   Telegram message with everything needed to publish it on Behance (and
   Dribbble for websites): the draft link, title, tags, categories and
   description, ready to tap-and-copy. Behance and Dribbble have no public
   posting API, so this last click stays with you. A project that is still
   not published gets one reminder a day.

2. Social. When you mark a project published in the app (with its Behance
   link), it puts the LinkedIn post into your autopost repo's queue/ folder,
   with the Behance cover as the image. Your daily autopost then publishes it
   at its next slot and shares it to the Facebook Page / Instagram you turned
   on. When it has gone out, the project shows "posted".

Secrets: NOTIFY_GH_TOKEN, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (same as Notify).
Variable (optional): AUTOPOST_REPO = owner/repo of the autopost (default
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
        "Authorization": f"Bearer {os.environ['NOTIFY_GH_TOKEN'].strip()}",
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


def exists(repo, path):
    return gh("GET", f"/repos/{repo}/contents/{path}").status_code == 200


def telegram(text):
    bot, chat = os.getenv("TELEGRAM_BOT_TOKEN", "").strip(), os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not bot or not chat:
        print("::warning::Telegram secrets missing, reminder printed only.\n" + text)
        return False
    r = requests.post(f"https://api.telegram.org/bot{bot}/sendMessage", json={
        "chat_id": chat, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}, timeout=30)
    if not r.ok:
        print(f"::warning::Telegram error {r.status_code}: {r.text[:300]}")
    return r.ok


e = lambda s: html.escape(str(s or ""), quote=False)


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40]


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


def linkedin_text(it):
    text = it["copy"]["linkedin"].strip()
    url = it["links"]["behance"]
    new, n = re.subn(r"[^.!?]*\bin the comments\.", f" Full case study: {url}", text)
    if not n:
        new = re.sub(r"(\s#)", f"\n\nFull case study: {url}\\1", text, count=1) if "#" in text else f"{text}\n\nFull case study: {url}"
    return re.sub(r"  +", " ", new).strip()


def behance_cover(url):
    """The Behance project's own share image (og:image), so the post shows the cover."""
    try:
        r = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0 (compatible; BrandHub/1.0)"})
        m = re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', r.text) or \
            re.search(r'<meta[^>]+content="([^"]+)"[^>]+property="og:image"', r.text)
        if not m:
            return None
        img = requests.get(html.unescape(m.group(1)), timeout=40)
        if img.ok and img.headers.get("content-type", "").startswith("image/") and len(img.content) > 5000:
            return img.content
    except requests.RequestException as ex:
        print(f"::warning::Could not get Behance cover: {ex}")
    return None


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    auto = os.getenv("AUTOPOST_REPO", "").strip() or f"{repo.split('/')[0]}/linkedin-autopost"
    reason = os.getenv("REASON", "schedule")
    plan, sha = read_json(repo, PLAN)
    now = dt.datetime.now(DHAKA)
    today = now.date().isoformat()
    changes = {}  # n -> dict of top-level fields to set
    notes = []

    # 1) social: queue LinkedIn posts for newly published projects, track what went out
    for it in plan["items"]:
        soc = dict(it.get("social") or {})
        li = soc.get("linkedin")
        if it.get("status") != "published" or not (it.get("links") or {}).get("behance"):
            continue
        if li == "queued" and soc.get("file"):
            if exists(auto, f"data/posted_queue/{soc['file']}"):
                soc["linkedin"] = "posted"
                soc["posted_on"] = today
                changes.setdefault(it["n"], {})["social"] = soc
                notes.append(f"#{it['n']} LinkedIn পোস্ট হয়ে গেছে")
            continue
        if li or not it["copy"].get("linkedin"):
            continue
        name = f"pf-{it['n']:02d}-{slug(it['title'].split('·')[0])}"
        r = put(auto, f"queue/{name}.txt", linkedin_text(it).encode("utf-8"), f"portfolio: queue post #{it['n']}")
        if r.status_code >= 300:
            print(f"::error::Could not write to {auto}/queue ({r.status_code}): {r.text[:300]}")
            continue
        img = behance_cover(it["links"]["behance"])
        if img:
            put(auto, f"queue/{name}.jpg", img, f"portfolio: cover for #{it['n']}")
        soc.update(linkedin="queued", file=f"{name}.txt", queued_on=today, image=bool(img))
        changes.setdefault(it["n"], {})["social"] = soc
        notes.append(f"✅ #{it['n']} {e(it['title'])}: LinkedIn পোস্ট queue-তে গেছে{' (cover ছবিসহ)' if img else ''}। "
                     "পরের autopost স্লটে যাবে, সাথে আপনার চালু করা Facebook/Instagram-এ।")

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
            if telegram(reminder_text(it, plan, repo, late)):
                changes.setdefault(it["n"], {})["reminded"] = today

    if notes:
        telegram("\n".join(notes))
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
