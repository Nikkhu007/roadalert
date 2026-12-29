export type Locale = "en" | "mr" | "hi";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "EN",
  mr: "मराठी",
  hi: "हिन्दी",
};

interface Messages {
  subtitle: string;
  live: string;
  syncing: string;
  offline: string;
  report: string;
  signIn: string;
  audit: string;
  exportCsv: string;
  alertsOn: string;
  alertsOff: string;
  kpiActive: string;
  kpiCritical: string;
  kpiCleared: string;
  kpiConfirms: string;
  searchPlaceholder: string;
  all: string;
  stillHere: string;
  cleared: string;
  resolve: string;
  restore: string;
  emptyTitle: string;
  emptyBody: string;
  resetFilters: string;
  safetyTitle: string;
  safetyBody: string;
  reportTitle: string;
  useGps: string;
  pickOnMap: string;
  broadcast: string;
  autosaved: string;
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    subtitle: "Two-Wheeler Hazard Stream • Pune & PCMC",
    live: "Live",
    syncing: "Syncing",
    offline: "Offline",
    report: "Report",
    signIn: "Sign in",
    audit: "Audit",
    exportCsv: "Export CSV",
    alertsOn: "Alerts On",
    alertsOff: "Alerts",
    kpiActive: "Active Hazards",
    kpiCritical: "High / Critical",
    kpiCleared: "Cleared (24h)",
    kpiConfirms: "Rider Confirms",
    searchPlaceholder: "Search landmark, area (Ravet, Wakad, Akurdi)...",
    all: "All",
    stillHere: "Still here",
    cleared: "Cleared",
    resolve: "Resolve",
    restore: "Restore",
    emptyTitle: "Roads look clear for this filter",
    emptyBody: "Spotted a pothole, spill, or waterlogging? Warn riders behind you.",
    resetFilters: "Reset Filters",
    safetyTitle: "How consensus auto-clearing works",
    safetyBody:
      "Every report broadcasts immediately over SSE with a safety TTL timer. When 3+ riders tap Cleared (matching or beating confirms), RoadAlert resolves the hazard automatically.",
    reportTitle: "Report Live Road Hazard",
    useGps: "Use GPS",
    pickOnMap: "Pick on Map",
    broadcast: "Broadcast Alert",
    autosaved: "Draft autosaved locally",
  },
  mr: {
    subtitle: "दुचाकी धोका थेट माहिती • पुणे आणि पीसीएमसी",
    live: "थेट",
    syncing: "जोडत आहे",
    offline: "ऑफलाइन",
    report: "कळवा",
    signIn: "लॉगिन",
    audit: "ऑडिट",
    exportCsv: "CSV डाउनलोड",
    alertsOn: "अलर्ट चालू",
    alertsOff: "अलर्ट",
    kpiActive: "सक्रिय धोके",
    kpiCritical: "गंभीर धोके",
    kpiCleared: "मोकळे (24 तास)",
    kpiConfirms: "स्वार पुष्टी",
    searchPlaceholder: "ठिकाण शोधा (रावेत, वाकड, आकुर्डी)...",
    all: "सर्व",
    stillHere: "अजून आहे",
    cleared: "मोकळे झाले",
    resolve: "निराकरण",
    restore: "पुन्हा सक्रिय",
    emptyTitle: "सध्या रस्ता मोकळा दिसत आहे",
    emptyBody: "खड्डा, तेल सांडणे किंवा पाणी साचणे दिसले? मागच्या स्वारांना सावध करा.",
    resetFilters: "फिल्टर काढा",
    safetyTitle: "ऑटो-क्लिअर कसे काम करते",
    safetyBody:
      "प्रत्येक रिपोर्ट SSE द्वारे तात्काळ सर्व स्वारांना दिसतो. 3+ स्वारांनी 'मोकळे झाले' दाबल्यावर धोका आपोआप बंद होतो.",
    reportTitle: "रस्त्यावरील धोका कळवा",
    useGps: "GPS वापरा",
    pickOnMap: "नकाशावर निवडा",
    broadcast: "अलर्ट पाठवा",
    autosaved: "मसुदा आपोआप जतन केला",
  },
  hi: {
    subtitle: "दोपहिया खतरा लाइव स्ट्रीम • पुणे और पीसीएमसी",
    live: "लाइव",
    syncing: "जुड़ रहा है",
    offline: "ऑफलाइन",
    report: "रिपोर्ट करें",
    signIn: "साइन इन",
    audit: "ऑडिट",
    exportCsv: "CSV निर्यात",
    alertsOn: "अलर्ट चालू",
    alertsOff: "अलर्ट",
    kpiActive: "सक्रिय खतरे",
    kpiCritical: "उच्च / गंभीर",
    kpiCleared: "साफ़ (24 घंटे)",
    kpiConfirms: "राइडर पुष्टि",
    searchPlaceholder: "जगह या क्षेत्र खोजें (रावत, वाकड, आकुर्डी)...",
    all: "सभी",
    stillHere: "अभी भी है",
    cleared: "साफ़ हुआ",
    resolve: "हल करें",
    restore: "पुनर्स्थापित",
    emptyTitle: "इस फ़िल्टर के लिए सड़क साफ़ है",
    emptyBody: "गड्ढा, तेल या जलभराव दिखा? पीछे आ रहे राइडर्स को सचेत करें।",
    resetFilters: "फ़िल्टर रीसेट",
    safetyTitle: "ऑटो-क्लियर कैसे काम करता है",
    safetyBody:
      "हर रिपोर्ट SSE से तुरंत सभी राइडर्स को दिखती है। 3+ राइडर्स द्वारा 'साफ़ हुआ' चुनने पर खतरा अपने-आप बंद हो जाता है।",
    reportTitle: "सड़क का खतरा रिपोर्ट करें",
    useGps: "GPS लें",
    pickOnMap: "मैप पर चुनें",
    broadcast: "अलर्ट भेजें",
    autosaved: "ड्राफ्ट अपने-आप सेव है",
  },
};
