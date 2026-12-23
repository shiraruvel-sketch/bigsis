import { BackButton, Card, ScreenHeader } from "../components/ui";
import { riskMeta } from "../components/riskMeta";

const ITEMS = [
  {
    title: "בקשה לסודיות ובידוד",
    level: "high",
    description: 'משפטים כמו "אל תספרי להורים" או "חברות שלך לא יבינו" נועדו להרחיק אותך מהאנשים שיכולים לעזור לך.',
    tip: "קשר בריא אף פעם לא דורש ממך להסתיר אותו מכולם.",
  },
  {
    title: "לחץ לעבור לאפליקציה פרטית",
    level: "high",
    description: "מעבר מהיר מאינסטגרם או טיקטוק לטלגרם או סנאפצ׳אט נועד לעיתים להקשות על תיעוד או דיווח.",
    tip: 'מותר לך להישאר בפלטפורמה שנוחה לך ולומר "אני נשארת כאן".',
  },
  {
    title: "הצפת מחמאות (Love Bombing)",
    level: "medium",
    description:
      '"את הכי בוגרת לגילך", "בחיים לא פגשתי מישהי כמוך" — מחמאות מוגזמות מוקדם מדי הן דרך קלאסית לבנות תלות רגשית.',
    tip: "שימי לב אם מיד אחרי המחמאות מגיעה בקשה אישית.",
  },
  {
    title: "שינוי טון כשאת אומרת לא",
    level: "medium",
    description: "אם הצד השני כועס, נעלב בהגזמה או גורם לך להרגיש אשמה כשאת מציבה גבול — זו מניפולציה.",
    tip: "זכותך להגיד לא בכל שלב, בלי להתנצל.",
  },
  {
    title: "בקשת תמונות או פרטים מזהים",
    level: "high",
    description: "בקשה לתמונה אישית, מיקום, בית ספר או מתי ההורים לא בבית עלולה לשמש ללחץ או סחיטה בהמשך.",
    tip: "לא שולחים תמונות אישיות או פרטים מזהים למי שלא מכירים במציאות.",
  },
];

export default function GuidePage() {
  return (
    <div className="space-y-4 pt-2">
      <BackButton />
      <ScreenHeader title="מדריך: מה מסוכן ולמה" subtitle="סימני אזהרה שכדאי להכיר — כדי שתמיד תישארי בשליטה." />
      <div className="space-y-3">
        {ITEMS.map((item) => {
          const risk = riskMeta(item.level);
          return (
            <Card key={item.title} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-extrabold text-[#2A1821] text-sm">{item.title}</h3>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold flex-shrink-0 ${risk.badgeBg} ${risk.badgeText}`}>
                  {risk.label}
                </span>
              </div>
              <p className="text-xs text-[#4A3640] leading-relaxed">{item.description}</p>
              <div className="bg-[#FCEEF2] rounded-2xl px-3 py-2 text-xs font-semibold text-[#8C2645]">טיפ: {item.tip}</div>
            </Card>
          );
        })}
      </div>
      <p className="text-xs text-center text-[#6D5863] pb-2">
        משהו מרגיש לא בסדר? זו אף פעם לא אשמתך. מוקד 105 זמין בשבילך.
      </p>
    </div>
  );
}
