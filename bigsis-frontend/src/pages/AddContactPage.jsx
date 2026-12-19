import { useState } from "react";
import { BookUser } from "lucide-react";
import PlatformPicker, { cleanHandles } from "../components/PlatformPicker";
import { BackButton, Button, Card, INPUT_CLASS, ScreenHeader } from "../components/ui";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { pickPhoneContact } from "../services/native";

export default function AddContactPage() {
  const { addContact, native } = useAppData();
  const { navigate } = useRouter();
  const { showToast } = useUi();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // All apps start OFF — she turns on only the apps where she talks with this person.
  const [apps, setApps] = useState({ platforms: [], handles: {} });

  const pick = async () => {
    const res = await pickPhoneContact();
    if (!res || res.cancelled) return;
    setName(res.name || "");
    setPhone(res.phone || "");
  };

  const submit = (e) => {
    e.preventDefault();
    const res = addContact(name, apps.platforms, { handles: cleanHandles(apps), phone });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    navigate("/", { replace: true });
    showToast(`${res.contact.name} נוסף לרשימת המעקב`);
  };

  return (
    <form onSubmit={submit} className="space-y-5 pt-2">
      <BackButton />
      <ScreenHeader title="הוספת איש קשר למעקב" subtitle="כדאי לנטר שיחות עם זרים או שיחות שמדאיגות אותך." />

      {native && (
        <Button variant="soft" onClick={pick}>
          <BookUser className="w-4 h-4" />
          <span>בחירה מאנשי הקשר בטלפון</span>
        </Button>
      )}

      <Card className="p-5 space-y-4">
        <div>
          <label htmlFor="contact-name" className="block text-sm font-bold text-[#1E1B3A] mb-1.5">איך לקרוא לו באפליקציה?</label>
          <input
            id="contact-name"
            type="text"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder="למשל: דניאל מהחוג"
            className={`${INPUT_CLASS} py-3 px-4`}
          />
        </div>

        {(native || phone) && (
          <div>
            <label htmlFor="contact-phone" className="block text-sm font-bold text-[#1E1B3A] mb-1.5">
              מספר טלפון <span className="font-normal text-[#7D7696]">(לא חובה)</span>
            </label>
            <input
              id="contact-phone"
              type="tel"
              dir="ltr"
              inputMode="tel"
              value={phone}
              maxLength={20}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="050-0000000"
              className={`${INPUT_CLASS} text-left`}
            />
            <p className="text-[11px] text-[#7D7696] mt-1">עוזר לזהות אותו בוואטסאפ גם כשהמספר לא שמור אצלך.</p>
          </div>
        )}
      </Card>

      <Card className="p-5 space-y-3">
        <div>
          <div className="text-sm font-bold text-[#1E1B3A]">באילו אפליקציות ללוות?</div>
          <p className="text-[11px] text-[#7D7696] mt-0.5">
            הפעילי רק את האפליקציות שבהן אתם מדברים, וכתבי את השם שלו בכל אחת — בדיוק כמו שהוא מופיע בהתראות.
            אם תשאירי ריק, נחפש לפי השם שלמעלה.
          </p>
        </div>
        <PlatformPicker value={apps} onChange={setApps} nameHint={name.trim()} />
        <p className="text-[11px] text-[#7D7696]">הודעות בקבוצות לא נבדקות — רק שיחות אישיות. הכול נשמר רק בטלפון שלך.</p>
      </Card>

      <Button type="submit" size="lg" className="shadow-md" disabled={!apps.platforms.length}>
        {apps.platforms.length ? "הוספה למעקב" : "הפעילי לפחות אפליקציה אחת"}
      </Button>
    </form>
  );
}
