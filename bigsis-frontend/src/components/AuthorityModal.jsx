import { ChevronLeft, MessageCircle, Phone, ShieldCheck, Users } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { useRouter } from "../context/RouterContext";
import { useUi } from "../context/UiContext";
import { callNumber, HOTLINE_105, HOTLINE_105_WHATSAPP_DISPLAY, openHotlineWhatsApp, openWhatsApp, sendSms } from "../services/dialer";
import { CloseButton, Modal } from "./ui";

/** "התקשרי לגורם מוסמך": 105 by phone, 105 on WhatsApp, or one of her emergency contacts. */
export default function AuthorityModal() {
  const { authority, closeAuthority } = useUi();
  const { emergencyContacts } = useAppData();
  const { navigate } = useRouter();
  if (!authority) return null;

  const run = (fn) => () => {
    closeAuthority();
    fn();
  };

  return (
    <Modal title="התקשרי לגורם מוסמך" onClose={closeAuthority} placement="sheet" className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-lg text-[#1E1B3A]">התקשרי לגורם מוסמך</h3>
        <CloseButton onClick={closeAuthority} />
      </div>
      <p className="text-sm text-[#433E59] leading-relaxed">
        את לא לבד. מוקד 105 הוא המוקד הלאומי להגנה על ילדים ונוער ברשת — דיסקרטי ומכבד, גם אם את לא בטוחה
        שזה &quot;מספיק רציני&quot;.
      </p>

      <div className="space-y-2.5">
        <Option
          icon={<Phone className="w-5 h-5" />}
          tone="red"
          title="מוקד 105 – שיחה טלפונית"
          subtitle="פותח את החייגן עם 105, את לוחצת ״חיוג״"
          onClick={run(() => callNumber(HOTLINE_105))}
        />
        <Option
          icon={<MessageCircle className="w-5 h-5" />}
          tone="green"
          title="מוקד 105 – פנייה בוואטסאפ"
          subtitle={<span dir="ltr">{HOTLINE_105_WHATSAPP_DISPLAY}</span>}
          onClick={run(openHotlineWhatsApp)}
        />
      </div>

      <div className="space-y-2">
        <div className="text-sm font-bold text-[#1E1B3A] flex items-center gap-1.5">
          <Users className="w-4 h-4 text-[#E11D48]" />
          <span>אנשי החירום שלך</span>
        </div>
        {emergencyContacts.length === 0 ? (
          <button
            type="button"
            onClick={run(() => navigate("/emergency"))}
            className="w-full text-right bg-[#F8F6FD] rounded-2xl p-3 text-xs font-bold text-[#5B3FD1] flex items-center justify-between"
          >
            <span>עדיין לא הגדרת אנשי חירום — להוספה עכשיו</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        ) : (
          emergencyContacts.map((c) => (
            <div key={c.id} className="bg-[#F8F6FD] rounded-2xl p-2.5 flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#FFF4F1] text-[#E11D48] font-extrabold flex items-center justify-center flex-shrink-0">
                {c.name.charAt(0)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-sm text-[#1E1B3A] truncate">{c.name}</div>
                <div className="text-[11px] text-[#6B6584]">{c.relation}</div>
              </div>
              <div className="flex gap-1 flex-shrink-0">
                <Pill onClick={run(() => callNumber(c.phone))}>חיוג</Pill>
                <Pill onClick={run(() => sendSms(c.phone))}>SMS</Pill>
                <Pill onClick={run(() => openWhatsApp(c.phone))}>וואטסאפ</Pill>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="text-[11px] text-center text-[#7D7696] flex items-center justify-center gap-1">
        <ShieldCheck className="w-3.5 h-3.5" />
        שום תוכן מהשיחות לא נשלח בלי שתחליטי.
      </p>
    </Modal>
  );
}

function Option({ icon, title, subtitle, tone, onClick }) {
  const tones = {
    red: "bg-gradient-to-l from-[#E11D48] to-[#F43F5E] text-white shadow-[0_10px_24px_-8px_rgba(225,29,72,0.45)]",
    green: "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]",
  };
  return (
    <button type="button" onClick={onClick} className={`w-full rounded-2xl p-3.5 flex items-center gap-3 text-right transition active:scale-[0.99] ${tones[tone]}`}>
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${tone === "red" ? "bg-white/20" : "bg-white"}`}>{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold text-[15px]">{title}</span>
        <span className={`block text-[11px] mt-0.5 ${tone === "red" ? "text-white/85" : "text-[#047857]"}`}>{subtitle}</span>
      </span>
      <ChevronLeft className="w-4 h-4 flex-shrink-0 opacity-70" />
    </button>
  );
}

function Pill({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="px-2.5 py-1.5 rounded-full bg-white text-[#3B2F7E] text-[11px] font-bold shadow-sm hover:bg-[#F4F0FC]">
      {children}
    </button>
  );
}
