# Brand Hub

পার্সোনাল ব্র্যান্ড চালানোর একটা ফ্রি অ্যাপ। ফোনে ইনস্টল হয়, কম্পিউটারের ব্রাউজারেও চলে।
- সব GitHub প্রজেক্ট এক জায়গায় দেখা ও চালানো যায়।
- প্রতিটা Actions রানের Telegram নোটিফিকেশন আসে।
- অটোপোস্ট দেখা ও চালানো যায় (LinkedIn, Facebook; পরে আরো প্ল্যাটফর্ম)।
- অফিসের টাস্ক লগ রাখা যায় Google Sheet-এ।
- AI সহকারী আছে।
- এক্সট্রা হিসেবে টাকার হিসাব চালু করা যায়।

এই repo শুধু অ্যাপের। অটোপোস্টের repo (যেমন `linkedin-autopost`) আলাদা থাকে। এই অ্যাপ সেটাকে শুধু পড়ে ও বাটন চাপলে চালায়। সেখানে কিছু বদলায় না, যতক্ষণ না আপনি নিজে অ্যাপ থেকে কিছু সেভ করেন।

## ফোল্ডারে কী আছে
| ফোল্ডার | কাজ |
|---|---|
| `docs/` | অ্যাপ (GitHub Pages থেকে চলে) |
| `.github/workflows/notify.yml` + `src/notify.py` | প্রতি ১০ মিনিটে আপনার সব repo-র Actions দেখে Telegram-এ জানায় |
| `sheet-bridge/Code.gs` | Google Sheet-এর সাথে অ্যাপের সংযোগ (Apps Script) |

## সেটআপ
1. **repo বানান:** github.com/new খুলুন।
   - নাম: `brand-hub`
   - **Public** বাছুন। ফ্রি GitHub Pages শুধু public repo-তে চলে। এখানে কোনো গোপন তথ্য থাকে না।
   - **Create repository** চাপুন।
2. **ফাইল আপলোড:** zip খুলুন। ভেতরের সব কিছু (`docs`, `src`, `.github`, `sheet-bridge`, `README.md`) **Add file → Upload files**-এ টেনে দিন, তারপর **Commit changes** চাপুন।
   - Mac-এ `.github` না দেখালে **Cmd + Shift + .** চাপুন।
3. **Pages চালু করুন:** **Settings → Pages** খুলুন।
   - Source: Deploy from a branch
   - Branch: `main`, ফোল্ডার: `/docs`
   - **Save** চাপুন। ২-৩ মিনিট পর লিংক আসবে: `https://<username>.github.io/brand-hub/`
4. **GitHub token বানান:** github.com/settings/personal-access-tokens/new খুলুন।
   - Repository access: **All repositories**
   - Read and write: Actions, Contents, Issues, Workflows, Variables
   - Read-only: Pages, Deployments
   - **Generate token** চাপুন, তারপর কপি করুন।
5. **ফোনে খুলুন:** Chrome-এ লিংক খুলুন। গাইডে নাম, ছবি আর token দিন। তারপর **⋮ → Add to Home screen**।
   - অ্যাপ নিজেই আপনার অটোপোস্ট repo খুঁজে নেয় (যে repo-তে `daily-post.yml` আছে)।

## Telegram নোটিফিকেশন (ঐচ্ছিক)
1. Telegram-এ @BotFather-কে `/newbot` পাঠিয়ে বট বানান। বটকে `hi` পাঠান।
2. অ্যাপে **আমি → সংযোগ → Notifications**-এ বটের token দিয়ে **Find my chat** চাপুন।
3. **এই `brand-hub` repo-র** Settings → Secrets and variables → Actions-এ ৩টা secret দিন:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
   - `NOTIFY_GH_TOKEN`: ধাপ ৪-এর token
4. **Actions → Notify updates → Run workflow** চাপুন। "Notifications are on" এলে কাজ শেষ।

## পোর্টফোলিও লঞ্চ (Behance, Dribbble, সোশ্যাল)
- ক্যালেন্ডার থাকে `docs/portfolio/plan.json`-এ। অ্যাপের হোমে **পোর্টফোলিও লঞ্চ** কার্ড চাপলে সব প্রজেক্ট দেখা যায়: তারিখ-সময় বদলানো, সব একসাথে রিশিডিউল, স্থগিত রাখা আর **Published** চাপা।
- `.github/workflows/portfolio.yml` প্রতি ঘণ্টায় চলে (`src/portfolio.py`):
  - কোনো প্রজেক্টের সময় (ঢাকা) এলে Behance draft লিংক আর title, tags, description পাঠায়: Telegram সেটআপ থাকলে Telegram-এ, না থাকলে এই repo-তে একটা GitHub issue খোলে (GitHub ইমেইল করে, অ্যাপের হোমেও দেখায়)। Behance আর Dribbble-এর পোস্ট করার API নেই, তাই publish আপনি নিজে চাপেন। না হলে দিনে একবার আবার মনে করায়।
  - Published চাপার পর `linkedin-autopost` নিজেই এই প্ল্যান পড়ে, পরের LinkedIn স্লটে Behance লিংক আর cover ছবিসহ পোস্ট করে, আর চালু থাকলে Facebook Page/Instagram-এ। পোস্ট হলে অ্যাপে "posted" দেখায়।
- কোনো personal token লাগে না, workflow-এর নিজের GITHUB_TOKEN দিয়েই চলে। autopost repo-র নাম আলাদা হলে variable `AUTOPOST_REPO` দিন।
- X আর Pinterest-এর লেখা প্ল্যানে রাখা আছে, অ্যাকাউন্ট কানেক্ট হলে যোগ হবে।

## টাস্ক শিট (ঐচ্ছিক)
1. শিট খুলুন → Extensions → Apps Script।
2. `sheet-bridge/Code.gs` পেস্ট করুন। `SECRET` লাইনে নিজের পাসওয়ার্ড বসিয়ে সেভ করুন।
3. **Deploy → New deployment → Web app**:
   - Execute as: Me
   - Who has access: Anyone
   - URL কপি করুন।
4. অ্যাপে **আমি → সংযোগ → Task sheet**-এ URL আর SECRET দিন।

## অন্যকে দিতে চাইলে
তিনি এই repo **Fork** করে নিজের Pages চালু করবেন, তারপর নিজের token দেবেন। অ্যাপে আপনার কোনো তথ্য লেখা নেই।

## নিরাপত্তা
- token, key আর SECRET শুধু ফোনে বা GitHub Secrets-এ থাকে, কোথাও commit হয় না।
- প্রোফাইলে যা সেভ করবেন (নাম, ছবি, কালার) সেটা এই public repo-তে `docs/profile.json` হিসেবে থাকে।
- টাকার হিসাব কখনো এই repo-তে যায় না। ব্যাকআপ চাইলে আলাদা **private** repo দিন।
