/** Traffic-light risk presentation. Color is always paired with a Hebrew label. */
export const RANK = { none: 0, medium: 1, high: 2 };

const RISK = {
  high: {
    label: "סיכון גבוה",
    subtitle: "כדאי להיזהר, ויש לנו רעיונות איך",
    badgeBg: "bg-[#FFF1F3]",
    badgeText: "text-[#BE123C]",
    dotBg: "bg-[#E11D48]",
    borderColor: "border-[#FDA4AF]",
    avatarBg: "bg-[#FFF1F3] text-[#BE123C]",
  },
  medium: {
    label: "לשים לב",
    subtitle: "זוהו ניסוחים ששווה לעצור לגביהם",
    badgeBg: "bg-[#FFFBEB]",
    badgeText: "text-[#B45309]",
    dotBg: "bg-[#F59E0B]",
    borderColor: "border-[#FCD34D]",
    avatarBg: "bg-[#FFFBEB] text-[#B45309]",
  },
  none: {
    label: "תקין",
    subtitle: "לא זוהו דפוסי סיכון עד כה",
    badgeBg: "bg-[#ECFDF5]",
    badgeText: "text-[#047857]",
    dotBg: "bg-[#10B981]",
    borderColor: "border-[#6EE7B7]",
    avatarBg: "bg-[#ECFDF5] text-[#047857]",
  },
};

export function riskMeta(level) {
  return RISK[level] || RISK.none;
}
