import type { Locale } from "./i18n";

const SPEECH_LANG: Record<Locale, string> = {
  en: "en-IN",
  mr: "mr-IN",
  hi: "hi-IN",
};

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function buildHazardAnnouncement(
  hazard: { title: string; area: string; severity: string },
  locale: Locale,
): string {
  if (locale === "mr") {
    return `${hazard.area} येथे ${hazard.severity === "critical" ? "गंभीर" : "महत्त्वाचा"} धोका: ${hazard.title}`;
  }
  if (locale === "hi") {
    return `${hazard.area} में ${hazard.severity === "critical" ? "गंभीर" : "ज़रूरी"} खतरा: ${hazard.title}`;
  }
  const sev = hazard.severity === "critical" ? "Critical" : "High risk";
  return `${sev} alert in ${hazard.area}. ${hazard.title}`;
}

export function speakText(text: string, locale: Locale): boolean {
  if (!isSpeechSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = SPEECH_LANG[locale] ?? "en-IN";
    utter.rate = 0.98;
    utter.pitch = 1.0;

    // Prefer a matching regional voice if installed on device
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === utter.lang.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(locale)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in"));
    if (preferred) {
      utter.voice = preferred;
    }

    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
