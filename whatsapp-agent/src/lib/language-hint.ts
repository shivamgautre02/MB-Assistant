import type { Message } from "@/lib/types";

/**
 * Small AI models often answer Marathi typed in English letters in Hindi, or
 * copy the language of their own earlier replies. These everyday words tell the
 * languages apart, so the app can name the right one. Words that both languages
 * use (nahi, ka, kal) and farm words everyone uses (worker, booking) are left out.
 */
const WORDS = {
  Marathi:
    "payje pahije pahijet paije payjet havet hava havi mala sati sathi saathi ahe aahe ahet aahet kuthe kuthla kadhi " +
    "kiti kasa kashi kase sanga dya ani aani shetat sheti madhe udya amhi tumhi majha majhi maza mazi tumcha tumchi milel karaycha karaychi karayche kraycha kraychi krayche " +
    "आहे आहेत पाहिजे पाहिजेत हवा हवी हवे हवेत मला साठी कुठे कधी काय किती कसा कशी कसे सांगा द्या आणि शेतात मध्ये उद्या आम्ही तुम्ही माझा माझी माझे तुमचा तुमची मिळेल",
  Hindi:
    "chahiye chaiye chahie mujhe muje hai hain liye kahan kaha kab kya kitna kitne kaise batao bataye bataiye dijiye mera meri mere aap aapka hum mein karna milega karo karte kre kro krna krni krte " +
    "है हैं चाहिए मुझे लिए कहाँ कहां कब क्या कितना कितने कैसे बताओ बताइए बताएं दीजिए मेरा मेरी मेरे आप हम में मैं और करना मिलेगा करो करते",
  English: "the is are what how when where which need want please can i my you your does",
};
type Language = keyof typeof WORDS;
const LANGUAGE_OF = new Map(
  (Object.keys(WORDS) as Language[]).flatMap((language) =>
    WORDS[language].split(" ").map((word) => [word, language] as const),
  ),
);

/** Names of the languages, for someone who answers with just that. */
const CHOICES: Record<string, Language> = {
  मराठी: "Marathi", marathi: "Marathi",
  हिंदी: "Hindi", हिन्दी: "Hindi", hindi: "Hindi",
  english: "English", इंग्रजी: "English", अंग्रेजी: "English",
};
/** The language a message chooses, when it is nothing but a language's name. */
export const chosenLanguage = (text: string): Language | null => CHOICES[text.trim().toLowerCase()] ?? null;

function languageOf(text: string): Language | null {
  const chosen = chosenLanguage(text);
  if (chosen) return chosen;
  const score: Record<Language, number> = { Marathi: 0, Hindi: 0, English: 0 };
  for (const word of text.toLowerCase().split(/[^\p{L}\p{M}]+/u)) {
    const language = LANGUAGE_OF.get(word);
    if (language) score[language] += 1;
  }
  const [best, second] = (Object.keys(score) as Language[]).sort((a, b) => score[b] - score[a]);
  return score[best] > score[second] ? best : null;
}

/** The language and script the person writes in, or null when their messages do not show it. */
export function detectLanguage(history: Pick<Message, "role" | "content">[]) {
  // Newest first: a place name or "ok" says nothing, so older messages decide then.
  const texts = history.filter((m) => m.role === "user").map((m) => m.content).reverse();
  const language = texts.map(languageOf).find(Boolean);
  const written = texts.find((text) => /\p{L}/u.test(text));
  if (!language || !written) return null;
  return { language, latin: !/\p{Script=Devanagari}/u.test(written) };
}

/** One line naming the language and script to reply in, or "" when it is not clear. */
export function languageHint(history: Pick<Message, "role" | "content">[]) {
  const detected = detectLanguage(history);
  if (!detected) return "";
  const { language, latin } = detected;
  if (language === "English") return "The person writes English. Write the whole reply in English.";
  const script = latin ? "English letters (a-z), with no Devanagari at all" : "Devanagari letters";
  return (
    `The person writes ${language}. Write the whole reply in ${language}, not ${language === "Marathi" ? "Hindi" : "Marathi"}, ` +
    `in ${script}, even if earlier replies in this chat were different.`
  );
}
