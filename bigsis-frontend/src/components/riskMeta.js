/** Risk presentation harmonized with the modern rose/pink palette. */
export const RANK = { none: 0, medium: 1, high: 2 };

const RISK = {
  high: {
    label: "סיכון גבוה",
    subtitle: "כדאי להיזהר, ויש לנו רעיונות איך",
    badgeBg: "bg-[#FCE8EE]",
    badgeText: "text-[#9D1C3D]",
    dotBg: "bg-[#C82850]",
    borderColor: "border-[#E8A9BA]",
    avatarBg: "bg-[#FCE8EE] text-[#9D1C3D]",
  },
  medium: {
    label: "לשים לב",
    subtitle: "זוהו ניסוחים ששווה לעצור לגביהם",
    badgeBg: "bg-[#FDF2EC]",
    badgeText: "text-[#9A5536]",
    dotBg: "bg-[#EAB308]",
    borderColor: "border-[#ECC9B8]",
    avatarBg: "bg-[#FDF2EC] text-[#9A5536]",
  },
  none: {
    label: "תקין",
    subtitle: "לא זוהו דפוסי סיכון עד כה",
    badgeBg: "bg-[#EDF7F3]",
    badgeText: "text-[#28755E]",
    dotBg: "bg-[#349477]",
    borderColor: "border-[#C2E2D6]",
    avatarBg: "bg-[#FCEEF2] text-[#A63456]",
  },
};

export function riskMeta(level) {
  return RISK[level] || RISK.none;
}
