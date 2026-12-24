/**
 * ============================================================
 *  INVITATION SETTINGS — edit this file only.
 *  إعدادات الدعوة — عدّل هذا الملف فقط.
 * ============================================================
 */
const CONFIG = {
  // Couple ---------------------------------------------------
  groom: { ar: "حسين", en: "Hussien", initial: "ح" },
  bride: { ar: "جومانا", en: "Gomana", initial: "ج" },

  // Event ----------------------------------------------------
  eventTitle: "خطوبة",
  // ISO date with the Cairo offset (+02:00). The countdown uses this.
  eventDate: "2027-01-20T20:00:00+02:00",
  eventDurationHours: 4, // used for the calendar entry
  timeZone: "Africa/Cairo",

  // Optional: override the automatic Arabic date/time text.
  // Leave as null to generate it from eventDate.
  dateText: null, // e.g. "الأربعاء ٢٠ يناير ٢٠٢٧"
  timeText: null, // e.g. "الساعة ٨ مساءً"

  // Venue ----------------------------------------------------
  venue: {
    name: "قاعة الملك",
    nameEn: "King Hall",
    address: "", // e.g. "شارع ...، القاهرة" (optional, shown under the name)
    // Paste the "Share → Copy link" URL from Google Maps here:
    mapUrl: "https://www.google.com/maps/search/?api=1&query=%D9%82%D8%A7%D8%B9%D8%A9%20%D8%A7%D9%84%D9%85%D9%84%D9%83",
  },

  // WhatsApp number that receives RSVPs.
  // International format, digits only, no "+" or leading zeros: 2010XXXXXXXX
  whatsappNumber: "201000000000",

  // Music (file inside /public, or a full https:// URL)
  music: { src: "/assets/music.mp3", volume: 0.45 },

  // Texts ----------------------------------------------------
  verse: {
    text: "وَمِنْ آيَاتِهِ أَنْ خَلَقَ لَكُم مِّنْ أَنفُسِكُمْ أَزْوَاجًا لِّتَسْكُنُوا إِلَيْهَا وَجَعَلَ بَيْنَكُم مَّوَدَّةً وَرَحْمَةً",
    source: "سورة الروم — ٢١",
  },
  blessing: "بارك الله لكما، وبارك عليكما، وجمع بينكما في خير",

  // Link preview (WhatsApp / Facebook) --------------------------
  share: {
    title: "دعوة خطوبة حسين و جومانا 💍",
    description: "يسعدنا حضوركم ومشاركتكم فرحتنا — الأربعاء ٢٠ يناير ٢٠٢٧، الساعة ٨ مساءً في قاعة الملك",
    image: "/assets/og-image.jpg", // 1200×630
  },

  // Permanent wishes wall storage (Supabase) -----------------
  supabase: {
    url: "https://exqwrqcpbjyydmdmikuj.supabase.co",
    key: "sb_publishable_1B2tO1HlWl74BxsScNi0UA_K4wqJ4Kb",
  },
};

export default CONFIG;
