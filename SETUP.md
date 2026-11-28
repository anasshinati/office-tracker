# إعداد تطبيق متابعة المشاريع

التطبيق ملفات ثابتة (HTML/CSS/JS) تتخزن بياناتها في Firebase وتُستضاف على Netlify.

## 1. Firebase (الدخول والبيانات)
1. ادخل https://console.firebase.google.com وأنشئ مشروعاً (Add project). عطّل Google Analytics.
2. من **Build > Authentication** اضغط Get started وفعّل **Email/Password**.
3. من **Build > Firestore Database** اضغط Create database، اختر **production mode** وأقرب منطقة.
4. افتح `firestore.rules` وغيّر الكلمة `غيّر-هذا-الكود` إلى كود إعداد سري تختاره (احفظه). ثم الصق الملف كله في **Firestore > Rules** واضغط Publish.
5. من **Project settings > Your apps** أضف تطبيق ويب (`</>`) وانسخ قيم الإعداد إلى `firebase-config.js`.

## 2. Netlify (الاستضافة)
1. ادخل https://app.netlify.com وسجل بحساب GitHub.
2. **Add new site > Import an existing project > GitHub** واختر `office-tracker`.
3. اترك Build command فارغاً، وPublish directory اكتب فيه `.` ثم Deploy.
4. انسخ عنوان الموقع، وأضفه في Firebase: **Authentication > Settings > Authorized domains**.

## 3. أول استعمال
1. افتح الموقع واضغط «أول مرة؟ إعداد المكتب»، وأنشئ حساب المدير بكود الإعداد.
2. من تبويب «الموظفون» أضف كل موظف (اسم مستخدم وكلمة سر).
3. على الجوال: «إضافة إلى الشاشة الرئيسية» من قائمة المتصفح.

## ملاحظات أمان
- كل موظف يقرأ مشاريعه فقط، ويحدّث الحالة والملاحظة فقط، والقواعد تفرض هذا في الخادم.
- ما فيه استرجاع كلمة سر لأسماء المستخدمين البسيطة؛ لو نسيها موظف أضف له حساباً جديداً.
