# Meta bridge: Facebook Page + Instagram (Brand Hub)

এটা আপনার নিজের ছোট একটা Google Apps Script। আপনার Page-এর টোকেন এখানেই থাকে, ফোনে বা GitHub-এ না।
এটা দিয়ে Brand Hub থেকে পারবেন:

- আপনার সব Facebook Page আর তার সাথে যুক্ত Instagram (Business/Creator) অটো খুঁজে কানেক্ট করা
- যেকোনো Page / Instagram-এ এখনই পোস্ট (ছবি সহ)
- প্রতিদিনের LinkedIn পোস্ট অটোমেটিক Facebook / Instagram-এ শেয়ার (যেগুলো আপনি চালু করবেন)
- কমেন্ট ইনবক্স: সব Page আর Instagram-এর নতুন কমেন্ট এক জায়গায়, সেখান থেকেই রিপ্লাই (AI খসড়া সহ)
- ফলোয়ার সংখ্যা হোমে

`linkedin-autopost` রিপোতে কিছুই বদলায় না। Bridge শুধু ওই রিপোর পাবলিক ফাইল **পড়ে**।

> সীমা: Facebook পার্সোনাল প্রোফাইলে Meta কাউকেই অ্যাপ দিয়ে পোস্ট করতে দেয় না, তাই শুধু Page। Instagram অবশ্যই Business বা Creator অ্যাকাউন্ট হতে হবে আর একটা Facebook Page-এর সাথে লিংক থাকতে হবে। Messenger/DM ইনবক্স এই ভার্সনে নেই, শুধু কমেন্ট।

---

## ধাপ ০: Instagram রেডি করুন (একবার)

1. Instagram অ্যাপ → Settings → **Account type and tools** → **Switch to professional account** (Creator বা Business)।
2. Facebook Page → Settings → **Linked accounts** → Instagram কানেক্ট করুন।

## ধাপ ১: Meta Developer অ্যাপ বানান (একবার, ~১০ মিনিট)

1. https://developers.facebook.com → **My Apps** → **Create app**।
2. Use case বাছার সময় নিন: **Manage everything on your Page** আর **Manage messaging & content on Instagram** (নাম একটু আলাদা দেখাতে পারে; Page আর Instagram-এর কাজ যেটায় লেখা সেটাই)।
3. Business portfolio চাইলে আপনার Page যেটায় আছে সেটা দিন, না থাকলে "I don't want to connect" দিন।
4. অ্যাপ তৈরি হলে **App settings → Basic** থেকে **App ID** আর **App secret** (Show চাপুন) পাবেন। Secret কাউকে দেবেন না, চ্যাটেও না।
5. **Facebook Login** (বা "Facebook Login for Business") প্রোডাক্ট যোগ করুন → Settings → **Valid OAuth Redirect URIs**-এ দিন:
   `https://shbappy-pro.github.io/brand-hub/`
   আর **Login with the JavaScript SDK** / **Client OAuth login** / **Web OAuth login** চালু রাখুন → Save।
6. অ্যাপটা **Development mode**-এই রাখুন। আপনি অ্যাপের মালিক, তাই নিজের Page-এ সব পারমিশন review ছাড়াই কাজ করে।

## ধাপ ২: Bridge বসান (একবার, ~৫ মিনিট)

1. https://script.google.com → **New project** → নাম দিন `Brand Hub Meta bridge`।
2. `Code.gs`-এর সব লেখা মুছে এই ফোল্ডারের `Code.gs` পুরোটা পেস্ট করুন → Save।
3. বাঁ পাশে ⚙️ **Project Settings** → নিচে **Script Properties** → **Add script property**, এই ৪টা:

   | Property | Value |
   |---|---|
   | `SECRET` | নিজে বানানো লম্বা একটা পাসওয়ার্ড (যেমন ২০+ অক্ষর) |
   | `META_APP_ID` | ধাপ ১-এর App ID |
   | `META_APP_SECRET` | ধাপ ১-এর App secret |
   | `AUTOPOST_REPO` | `shbappy-pro/linkedin-autopost` |

4. উপরে **Deploy → New deployment** → ⚙️ থেকে **Web app** → Execute as: **Me**, Who has access: **Anyone** → Deploy।
5. Google অনুমতি চাইবে → নিজের অ্যাকাউন্ট → "Google hasn't verified" এলে **Advanced → Go to … (unsafe)** → Allow (এটা আপনার নিজের স্ক্রিপ্ট)।
6. যে **Web app URL** দেখাবে (`https://script.google.com/macros/s/…/exec`) সেটা কপি করুন।

## ধাপ ৩: অ্যাপে কানেক্ট করুন

1. Brand Hub → **আমি → কানেকশন → Facebook & Instagram**।
2. **Meta bridge লিংক**-এ Web app URL, **key**-তে আপনার `SECRET`, **Meta App ID**-তে App ID দিন → **সেভ ও টেস্ট**।
3. **Facebook দিয়ে কানেক্ট করুন** চাপুন → Facebook-এ সব Page আর Instagram সিলেক্ট করে Continue → অ্যাপে ফিরে আসবে, "Xটা পেজ কানেক্ট হয়েছে" দেখাবে।
4. নিচে প্রতিটা Page / Instagram-এর পাশে টগল: চালু করলে প্রতিদিনের LinkedIn পোস্ট সেখানেও যাবে।

লগইন বাটনে সমস্যা হলে: https://developers.facebook.com/tools/explorer → ডানে আপনার অ্যাপ বাছুন → **User Token** → Permissions-এ এগুলো টিক দিন:
`pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement, pages_read_user_content, instagram_basic, instagram_content_publish, instagram_manage_comments, business_management`
→ **Generate Access Token** → টোকেনটা অ্যাপের "টোকেন দিয়ে করুন" ঘরে পেস্ট করুন। (চ্যাটে বা অন্য কোথাও না।)

App ID একবার সেভ করলে (আপনি মালিক বলে) সেটা `docs/app.json`-এ যায়, অন্য ডিভাইসে আবার দিতে হবে না।

## কীভাবে চলে

- **অটো শেয়ার:** Bridge প্রতি ঘণ্টায় একবার দেখে `linkedin-autopost`-এ আজকের (ঢাকা সময়) পোস্ট হয়েছে কিনা। হলে, দিনে একবার, চালু থাকা Page / Instagram-এ লেখা + কার্ড ছবি পোস্ট করে। LinkedIn সকাল ৯:২০-এ যায়, তাই Facebook / Instagram-এ সাধারণত ১০টা-১১টার মধ্যে যাবে।
- **নতুন পোস্ট:** কনটেন্ট → নতুন পোস্ট → "কোথায় পোস্ট হবে" থেকে LinkedIn / Page / Instagram বাছুন → এখনই পোস্ট। ছবি থাকলে সেটা JPEG করে আপনার রিপোর `media/` ফোল্ডারে রাখা হয় (Facebook/Instagram পাবলিক লিংক থেকে ছবি নেয়)। Instagram-এ ছবি ছাড়া পোস্ট হয় না।
- **ইনবক্স:** কনটেন্ট → ইনবক্স। প্রতিটা কমেন্টে রিপ্লাই, ✨ AI খসড়া, আর ↗ দিয়ে আসল পোস্ট খোলা। পাঠানোর আগে সবসময় কনফার্ম চায়।

## সমস্যা হলে

| দেখাচ্ছে | কী করবেন |
|---|---|
| `Wrong secret key` | অ্যাপের key আর Script Properties-এর `SECRET` হুবহু এক কিনা দেখুন |
| `Bridge didn't reply properly` | লিংক `/exec` দিয়ে শেষ কিনা, আর Deploy-এ Who has access = Anyone কিনা |
| Facebook-এ `URL blocked` / redirect error | ধাপ ১.৫-এর Redirect URI হুবহু (শেষের `/` সহ) দিন |
| পেজ আসছে কিন্তু Instagram আসছে না | Instagram professional কিনা আর Page-এর সাথে লিংক কিনা (ধাপ ০) |
| Instagram: `Media not ready` / image error | পরের বার আবার চেষ্টা হবে; বারবার হলে ছবিটা ছোট করুন |
| `Session has expired` | আবার "Facebook দিয়ে কানেক্ট করুন" চাপুন। পাসওয়ার্ড বদলালে বা অ্যাপ সরালে এটা লাগে |

Code.gs বদলালে: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy** (লিংক একই থাকে)।
