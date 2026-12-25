import { AttachmentCategory, Constitution, DoshaLevel, TherapyType } from "@ayurcare/shared";

export { foodRelationLabels, formatTiming, timingLabels } from "@ayurcare/shared";

export const constitutionLabels: Record<Constitution, string> = {
  VATA: "Vata",
  PITTA: "Pitta",
  KAPHA: "Kapha",
  VATA_PITTA: "Vata-Pitta",
  PITTA_KAPHA: "Pitta-Kapha",
  VATA_KAPHA: "Vata-Kapha",
  SAMA: "Sama (Tridosha)",
};

export const doshaLevelLabels: Record<DoshaLevel, string> = {
  NORMAL: "Normal",
  INCREASED: "Increased",
  DECREASED: "Decreased",
};

export const therapyLabels: Record<TherapyType, string> = {
  ABHYANGA: "Abhyanga",
  SHIRODHARA: "Shirodhara",
  SWEDANA: "Swedana",
  VAMANA: "Vamana",
  VIRECHANA: "Virechana",
  BASTI: "Basti",
  NASYA: "Nasya",
  RAKTAMOKSHANA: "Raktamokshana",
  PIZHICHIL: "Pizhichil",
  NJAVARAKIZHI: "Njavarakizhi",
  UDVARTANA: "Udvartana",
  KATI_BASTI: "Kati Basti",
  OTHER: "Other",
};

export const attachmentCategoryLabels: Record<AttachmentCategory, string> = {
  LAB_REPORT: "Lab report",
  SCAN: "Scan",
  PHOTO: "Photo",
  LEGACY_RECORD: "Paper record",
  OTHER: "Other",
};

// How form fields become values. An empty number or choice means "not filled in", not 0 or "".
export const numberField = {
  setValueAs: (value: unknown) => (value === "" || value === null ? null : Number(value)),
};
export const choiceField = { setValueAs: (value: unknown) => value || null };
