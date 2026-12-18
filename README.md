# أسئلة وزارية ⚡💖

تطبيق ويب تفاعلي لحظي للمرتبطين (أونلاين عبر الجوال بدون تحميل) مبني بـ **Next.js (App Router)** و **TypeScript** و **Tailwind CSS** و **Firebase Firestore Realtime**.

## المميزات
- **6 ألعاب ثنائية لحظية** داخل نفس الغرفة:
  1. تحدي XO النيون
  2. مين أكثر؟ (تصويت سري + عداد توافق)
  3. وش تختار؟ (تصويت سري)
  4. صراحة أو تحدٍ خفيف (مع سحب البطاقة وتخطي محدود مرتين لكل طرف)
  5. ذاكرة سريعة (شبكة 4×4)
  6. تخمين الإجابة (Mind Meld + احتساب نقطة توافق للمضيف)
- **3 ثيمات متزامنة لحظياً بين المضيف والضيف:**
  - سايبر بنك (`cyberpunk`)
  - بنك وأبيض (`pink_white`)
  - أزرق ملكي وأبيض (`royal_blue_white`)
- تصميم عربي RTL بالكامل، Mobile-First، مع دعم PWA كامل.

## النشر على Vercel
1. استورد هذا المستودع في [Vercel](https://vercel.com/new).
2. أضف متغيرات البيئة الستة التالية داخل **Settings → Environment Variables**:
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`
3. اضغط **Deploy** (أو **Redeploy** بعد إضافة المتغيرات).

## التشغيل المحلي
```bash
cp .env.example .env.local
# أضف مفاتيح Firebase داخل .env.local
npm install
npm run dev
```
