import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy – Golden Clinic" };

const CONTENT = {
  ar: {
    dir: "rtl",
    title: "سياسة الخصوصية",
    updated: "آخر تحديث: ديسمبر 2026",
    sections: [
      ["من نحن", "غولدن كلينك عيادة أسنان وتجميل تعمل في عرعرة وحيفا. تشرح هذه الصفحة كيف نتعامل مع بياناتك عند استخدام موقعنا أو خدمة الحجز عبر واتساب."],
      ["البيانات التي نجمعها", "عند الحجز نجمع: الاسم، رقم الهاتف، تفاصيل الموعد (الفرع، العلاج، التاريخ والوقت)، ومحتوى رسائل واتساب المرسلة لرقم الخدمة. لا نجمع بيانات دفع عبر واتساب."],
      ["كيف نستخدم البيانات", "نستخدم بياناتك لإدارة ملفك الطبي لدينا، تحديد المواعيد، وإرسال تأكيدات وتذكيرات عبر واتساب. لا نستخدمها لأغراض تسويقية دون موافقتك."],
      ["مشاركة البيانات", "لا نبيع بياناتك ولا نشاركها مع أي جهة خارجية، باستثناء أن رسائل واتساب تمر عبر منصة Meta (واتساب للأعمال) وفق سياساتها."],
      ["حفظ البيانات وحذفها", "تُحفظ بياناتك ضمن سجلات العيادة الطبية. يحق لك طلب الاطلاع على بياناتك أو تصحيحها أو حذف ما لا يلزم الاحتفاظ به قانونيًا."],
      ["التواصل", "لأي استفسار حول الخصوصية تواصل معنا عبر واتساب: ‎+972 55-263-6674."],
    ],
  },
  he: {
    dir: "rtl",
    title: "מדיניות פרטיות",
    updated: "עדכון אחרון: דצמבר 2026",
    sections: [
      ["מי אנחנו", "גולדן קליניק היא מרפאת שיניים ואסתטיקה הפועלת בערערה ובחיפה. עמוד זה מסביר כיצד אנו מטפלים בנתוניך בעת שימוש באתר או בשירות קביעת התורים בוואטסאפ."],
      ["אילו נתונים נאספים", "בעת קביעת תור נאספים: שם, מספר טלפון, פרטי התור (סניף, טיפול, תאריך ושעה) ותוכן הודעות הוואטסאפ שנשלחו למספר השירות. איננו אוספים פרטי תשלום בוואטסאפ."],
      ["כיצד אנו משתמשים בנתונים", "הנתונים משמשים לניהול התיק הרפואי, קביעת תורים ושליחת אישורים ותזכורות בוואטסאפ. לא נעשה בהם שימוש שיווקי ללא הסכמה."],
      ["שיתוף נתונים", "איננו מוכרים או משתפים את נתוניך עם צד שלישי, למעט העובדה שהודעות וואטסאפ עוברות דרך פלטפורמת Meta (WhatsApp Business) בהתאם למדיניותה."],
      ["שמירה ומחיקה", "הנתונים נשמרים ברשומות המרפאה. באפשרותך לבקש עיון, תיקון או מחיקה של נתונים שאינם מחויבי שמירה על פי דין."],
      ["יצירת קשר", "לשאלות בנושא פרטיות: וואטסאפ ‎+972 55-263-6674."],
    ],
  },
  en: {
    dir: "ltr",
    title: "Privacy Policy",
    updated: "Last updated: December 2026",
    sections: [
      ["Who we are", "Golden Clinic is a dental and aesthetic clinic operating in Ar'ara and Haifa. This page explains how we handle your data when you use our website or our WhatsApp booking service."],
      ["Data we collect", "When you book we collect: your name, phone number, appointment details (branch, treatment, date and time), and the content of WhatsApp messages sent to our service number. We do not collect payment details over WhatsApp."],
      ["How we use it", "Your data is used to manage your patient file, schedule appointments, and send confirmations and reminders over WhatsApp. It is not used for marketing without your consent."],
      ["Sharing", "We do not sell or share your data with third parties, except that WhatsApp messages are transmitted through Meta's WhatsApp Business platform under its own policies."],
      ["Retention and deletion", "Your data is kept as part of the clinic's medical records. You may request access to, correction of, or deletion of data we are not legally required to keep."],
      ["Contact", "For any privacy question, reach us on WhatsApp: +972 55-263-6674."],
    ],
  },
} as const;

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = CONTENT[(locale as keyof typeof CONTENT) in CONTENT ? (locale as keyof typeof CONTENT) : "en"];
  return (
    <main dir={t.dir} className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="font-display text-3xl lg:text-4xl font-semibold text-ink">{t.title}</h1>
      <div className="mt-2 h-0.5 w-24 bg-linear-to-r from-[#cda452] to-transparent rtl:bg-linear-to-l" />
      <p className="mt-3 text-sm text-muted">{t.updated}</p>
      <div className="mt-8 space-y-8">
        {t.sections.map(([heading, body]) => (
          <section key={heading}>
            <h2 className="font-display text-xl font-semibold text-ink">{heading}</h2>
            <p className="mt-2 leading-relaxed text-ink/80">{body}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
