# دعوة خطوبة حسين و جومانا

موقع دعوة خطوبة تفاعلي (صفحة واحدة، باللغة العربية RTL، مصمم أولاً للموبايل) يعمل على **Cloudflare Workers** مع قاعدة بيانات **Cloudflare D1** لحائط التهاني وصفحة إدارة محمية بكلمة سر.

---

## المحتويات والملفات المهمة

- [`public/config.js`](public/config.js) — **ملف الإعدادات الوحيد**: الأسماء، التاريخ والوقت، القاعة، رابط جوجل ماب، رقم الواتساب، ملف الموسيقى، الآية والدعاء، ونص معاينة الروابط.
- [`public/index.html`](public/index.html)، [`public/styles.css`](public/styles.css)، [`public/app.js`](public/app.js) — صفحة الدعوة الرئيسية (الظرف، الأسماء المتلألئة والبتلات، العد التنازلي، كارت التفاصيل والتقويم، تأكيد الحضور على واتساب، حائط التهاني العام، الألعاب النارية).
- [`public/admin.html`](public/admin.html)، [`public/admin.js`](public/admin.js) — صفحة إدارة التهاني للعرسان (`/admin`) لإخفاء أو إظهار أو حذف الرسائل.
- [`src/worker.js`](src/worker.js) — الـ API (`GET/POST /api/wishes` و `/api/admin/*`) وتوليد ملف التقويم `/calendar.ics` وتحديث وسوم Open Graph من `config.js`.
- [`schema.sql`](schema.sql) — جدول قاعدة بيانات D1 (`wishes` و `rate_events`).
- [`wrangler.toml`](wrangler.toml) — إعدادات النشر على Cloudflare Workers وربط قاعدة البيانات.

---

## التعديل قبل النشر

1. افتح `public/config.js` وعدّل:
   - `venue.mapUrl`: ضع رابط القاعة من Google Maps (**مشاركة ← نسخ الرابط**).
   - `whatsappNumber`: رقم الواتساب اللي هيستقبل تأكيدات الحضور بالصيغة الدولية بدون `+` (مثال: `201012345678`).
   - `venue.address`: (اختياري) العنوان التفصيلي تحت اسم القاعة.
2. (اختياري) لو حابب تغيّر الموسيقى، بدّل الملف `public/assets/music.mp3` بأي ملف MP3 هادي بنفس الاسم أو غيّر المسار في `config.js`.
3. (اختياري) لو عدّلت الأسماء أو التاريخ في `tools/og.html` وعايز تحدّث صورة معاينة الواتساب (`1200×630`):
   ```bash
   npm run og-image
   ```

---

## خطوات النشر على Cloudflare Workers + D1 (خطوة بخطوة)

تحتاج إلى حساب مجاني على [Cloudflare](https://dash.cloudflare.com) و [Node.js](https://nodejs.org) (نسخة 18 أو أحدث).

### 1. تثبيت الأدوات وتسجيل الدخول
```bash
npm install
npx wrangler login
```
سيفتح المتصفح لتسجيل الدخول إلى حساب Cloudflare الخاص بك.

### 2. إنشاء قاعدة بيانات D1
```bash
npx wrangler d1 create hussien-gomana-wishes
```
سيطبع الأمر معرف قاعدة البيانات (`database_id`) بهذا الشكل:
```toml
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```
انسخ هذا المعرف وضعه مكان `00000000-0000-0000-0000-000000000000` داخل ملف [`wrangler.toml`](wrangler.toml).

### 3. إنشاء الجداول في قاعدة البيانات
```bash
npm run db:init:remote
```
*(يعادل `npx wrangler d1 execute hussien-gomana-wishes --remote --file=./schema.sql`)*

### 4. تعيين كلمة سر صفحة الإدارة (Secret)
كلمة السر لا تُكتب في الكود أبداً، بل تُحفظ كـ Secret مشفّر في Cloudflare:
```bash
npx wrangler secret put ADMIN_PASSWORD
```
اكتب كلمة سر قوية واضغط Enter. *(اختياري: يمكنك أيضاً إضافة `npx wrangler secret put IP_SALT` بأي نص عشوائي لزيادة خصوصية تجزئة الـ IP).*

### 5. النشر!
```bash
npm run deploy
```
سيطبع `wrangler` رابط الموقع المباشر مثل `https://hussien-gomana.<your-subdomain>.workers.dev`.

### 6. إدارة التهاني
افتح `https://your-site.workers.dev/admin` وسجّل الدخول بكلمة السر التي أضفتها في الخطوة 4 لإخفاء أو إظهار أو حذف أي رسالة.

---

## التشغيل والاختبار محلياً

```bash
npm install
cp .dev.vars.example .dev.vars   # أو أنشئ .dev.vars وفيه ADMIN_PASSWORD="your-local-password"
npm run db:init:local
npm run dev
```
ولتشغيل اختبار المتصفح الكامل (مقاس موبايل + متصفحين منفصلين للتأكد من التزامن الفوري):
```bash
node tests/e2e.mjs
```
