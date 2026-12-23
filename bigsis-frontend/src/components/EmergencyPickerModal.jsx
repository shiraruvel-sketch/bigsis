import { MessageCircle, Phone } from "lucide-react";
import { callNumber, HELP_MESSAGE, openWhatsApp, sendSms } from "../services/dialer";
import { Button, CloseButton, Modal } from "./ui";

export default function EmergencyPickerModal({ contacts, onClose, onManage }) {
  return (
    <Modal title="לפנות לאיש החירום שלך" onClose={onClose} placement="sheet" className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-lg text-[#2A1821]">לפנות לאיש החירום שלך</h3>
        <CloseButton onClick={onClose} />
      </div>
      <div className="space-y-2.5">
        {contacts.map((c) => (
          <div key={c.id} className="bg-[#FDF9FA] border border-[#F1E2E6] rounded-2xl p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#FCEEF2] text-[#A63456] font-extrabold flex items-center justify-center">
                {c.name.charAt(0)}
              </span>
              <div className="min-w-0">
                <div className="font-bold text-sm text-[#2A1821] truncate">{c.name}</div>
                <div className="text-[11px] text-[#6D5863]">
                  {c.relation} · <span dir="ltr">{c.phone}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <Button variant="dark" size="sm" className="!rounded-xl !py-2 !px-2" onClick={() => callNumber(c.phone)}>
                <Phone className="w-3.5 h-3.5" /> חיוג
              </Button>
              <Button variant="soft" size="sm" className="!rounded-xl !py-2 !px-2 !bg-white border border-[#F1E2E6]" onClick={() => sendSms(c.phone)}>
                <MessageCircle className="w-3.5 h-3.5" /> SMS
              </Button>
              <Button variant="soft" size="sm" className="!rounded-xl !py-2 !px-2 !bg-white border border-[#F1E2E6]" onClick={() => openWhatsApp(c.phone)}>
                וואטסאפ
              </Button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-center text-[#947E89]">ההודעה שתישלח: ״{HELP_MESSAGE}״</p>
      <Button variant="muted" size="sm" onClick={onManage}>ניהול אנשי חירום</Button>
    </Modal>
  );
}
