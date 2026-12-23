import { useState } from "react";
import { HeartHandshake, MessageCircle, Phone, Share2, Trash2 } from "lucide-react";
import { BackButton, Button, Card, Chip, INPUT_CLASS, ScreenHeader } from "../components/ui";
import { EMERGENCY_RELATIONS, MAX_EMERGENCY_CONTACTS, useAppData } from "../context/AppDataContext";
import { useUi } from "../context/UiContext";
import { callNumber, HELP_MESSAGE, openWhatsApp, sendSms, SUPPORT_INVITE_MESSAGE } from "../services/dialer";

export default function EmergencyPage() {
  const { emergencyContacts, removeEmergencyContact } = useAppData();
  const { copyText } = useUi();

  return (
    <div className="space-y-4 pt-2">
      <BackButton />
      <ScreenHeader
        title="אנשי חירום"
        subtitle={`עד ${MAX_EMERGENCY_CONTACTS} אנשים שאת סומכת עליהם. הפנייה אליהם לא שולחת שום תוכן משיחות.`}
      />

      <div className="space-y-3">
        {emergencyContacts.map((ec) => (
          <Card key={ec.id} className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#FCEEF2] text-[#A63456] font-extrabold text-lg flex items-center justify-center flex-shrink-0">
                  {ec.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[#2A1821] text-sm truncate">{ec.name}</div>
                  <div className="text-xs text-[#6D5863]">
                    {ec.relation} · <span dir="ltr">{ec.phone}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeEmergencyContact(ec.id)}
                className="p-2 text-[#6D5863] hover:text-[#9D1C3D]"
                aria-label={`הסרת ${ec.name}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button variant="dark" size="sm" className="!rounded-xl !py-2 !px-2" onClick={() => callNumber(ec.phone)}>
                <Phone className="w-3.5 h-3.5" />
                <span>חיוג מהיר</span>
              </Button>
              <Button variant="soft" size="sm" className="!rounded-xl !py-2 !px-2" onClick={() => sendSms(ec.phone)}>
                <MessageCircle className="w-3.5 h-3.5" />
                <span>SMS</span>
              </Button>
              <Button variant="soft" size="sm" className="!rounded-xl !py-2 !px-2" onClick={() => openWhatsApp(ec.phone)}>
                וואטסאפ
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {emergencyContacts.length < MAX_EMERGENCY_CONTACTS && <AddEmergencyForm count={emergencyContacts.length} />}

      <div className="bg-[#F5ECEF] border border-[#F1E2E6] rounded-2xl px-4 py-3 text-xs text-[#4A3640]">
        <span className="font-bold text-[#8C2645]">ההודעה שתישלח ב-SMS / וואטסאפ: </span>״{HELP_MESSAGE}״
      </div>

      <div className="bg-[#FCEEF2] border border-[#F0D3DC] rounded-3xl p-4 space-y-2">
        <div className="font-bold text-sm text-[#8C2645] flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 text-[#C84B6E]" />
          <span>מעגל תמיכה — חברה תומכת</span>
        </div>
        <p className="text-xs text-[#4A3640] leading-relaxed">
          רוצה לעדכן חברה שהגדרת אותה כאיש חירום? ההזמנה לא כוללת שום מידע מהשיחות שלך.
        </p>
        <button
          type="button"
          onClick={() => copyText(SUPPORT_INVITE_MESSAGE)}
          className="w-full py-2.5 rounded-2xl bg-white border border-[#F0D3DC] hover:bg-[#FFF8FA] text-[#8C2645] text-xs font-bold flex items-center justify-center gap-1.5 transition"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>העתקת הודעת הזמנה לחברה</span>
        </button>
      </div>
    </div>
  );
}

function AddEmergencyForm({ count }) {
  const { addEmergencyContact } = useAppData();
  const { showToast } = useUi();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState(EMERGENCY_RELATIONS[0]);

  const submit = (e) => {
    e.preventDefault();
    const res = addEmergencyContact({ name, phone, relation });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    setName("");
    setPhone("");
    showToast("איש החירום נשמר במכשיר");
  };

  return (
    <form onSubmit={submit}>
      <Card className="p-4 space-y-3">
        <div className="font-bold text-sm text-[#2A1821]">
          הוספת איש חירום ({count}/{MAX_EMERGENCY_CONTACTS})
        </div>
        <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)}
          placeholder="שם (למשל: אמא / יעל)" aria-label="שם איש החירום" className={INPUT_CLASS} />
        <input type="tel" inputMode="tel" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)}
          placeholder="מספר טלפון" aria-label="מספר טלפון" className={INPUT_CLASS} />
        <div className="flex flex-wrap gap-2">
          {EMERGENCY_RELATIONS.map((r) => (
            <Chip key={r} active={relation === r} onClick={() => setRelation(r)}>{r}</Chip>
          ))}
        </div>
        <Button type="submit">שמירת איש חירום</Button>
      </Card>
    </form>
  );
}
