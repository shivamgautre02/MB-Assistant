import { detectLanguage } from "@/lib/language-hint";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";
import type { Message } from "@/lib/types";

/**
 * Ready answers for the questions people ask most, so they use no AI request.
 *
 * A ready answer is only given when EVERY word of the message is known and the
 * words fit one topic. A village, a date, a number, a complaint or any other
 * unknown word sends the message to the AI. A wrong ready answer is worse than
 * an AI request, so when in doubt leave a word out.
 *
 * Rates are read from RATES in system-prompt.ts. The other facts are written
 * here too: when the districts, links, fees or contact details change there,
 * change them in ANSWERS as well.
 */
type History = Pick<Message, "role" | "content">[];

/** Marathi, Marathi in English letters, Hindi, Hindi in English letters, English. */
type Text = [string, string, string, string, string];

const WORDS = {
  // Say nothing about the topic. "My", "when", "not" and "and" are left out on purpose.
  filler:
    "a an the is are am it i we you your in of for to do does can me what much please pls plz with sir madam team ok okay give tell show link " +
    "kya hai he hain h ka ki ke ko se mein liye mujhe muje hame hamein batao bataye bataiye bata dijiye dijie de ji bhai bhaiya kitna kitni kitne aapka apka aapke " +
    "kay ahe aahe ahet aahet cha chi che chya la mala amhala aamhala sanga dya sathi sati saathi bhau dada saheb kiti tumcha tumche " +
    "क्या है हैं का की के को से में लिए मुझे हमें बताओ बताइए बताएं बताइये दो दीजिए दीजिये जी भाई भैया कितना कितनी कितने आपका आपके " +
    "काय आहे आहेत चा ची चे च्या ला मला आम्हाला सांगा द्या साठी भाऊ दादा साहेब किती तुमचा तुमचे टीम लिंक सर",
  greet:
    "hi hii hello helo hey hlo namaste namaskar namskar namasker namste ram pranam good morning evening afternoon " +
    "नमस्ते नमस्कार नमस्कर नमस्के हेलो हॅलो हैलो हाय राम प्रणाम",
  thanks: "thanks thank thankyou thx dhanyavad dhanyawad dhanyvad shukriya aabhar abhar aabhari धन्यवाद शुक्रिया आभार आभारी थँक्यू थैंक्यू",
  help: "help madat madad sahayata मदत मदद सहायता",
  brand: "majurbook मजूरबुक मजुरबुक मजदूरबुक",
  want:
    "need want required pahije pahijet pahijen payje payjet paije havet hava lagtil chahiye chaiye chahie chahiy milel miltil milega milenge miltat " +
    "पाहिजे पाहिजेत हवे हवेत हवा हवी हवं लागतील चाहिए चाहिये मिळेल मिळतील मिलेगा मिलेंगे",
  how: "how kaise kese kaisa kasa kase kashi कैसे कसे कसा कशी",
  todo:
    "karna karni kare karen karu karein karaycha karaychi karayche karaych karavi karvi " +
    "करना करनी करे करें करू करायचा करायची करायचे करायचं करावी",
  where: "where kahan kaha kuthe kuthun kidhar कहाँ कहां कुठे कुठून",
  which: "which konta konte kontya kontyaa kaunsa kaunse kaun kis kin कोणते कोणत्या कोणता कौनसे कौन किस किन",
  rate: "rate rates price wage wages majuri majdoori mazduri mazdoori dar रेट दर मजुरी मजूरी मजदूरी",
  worker:
    "worker workers labour labours labor labors majur majoor mazur mazdoor majdoor mazdur majdur kamgar " +
    "मजूर मजुर मजदूर मजूरांची मजुरांचा मजुराचा मजूराचा मजदूरों कामगार वर्कर लेबर",
  job: "job jobs work kaam kam rojgar काम कामे जॉब रोजगार",
  book: "book booking बुक बुकिंग",
  register: "register registration nondani nondni naondani रजिस्टर रजिस्ट्रेशन नोंदणी पंजीकरण",
  app: "app apps application playstore play store download install ॲप ऐप एप अॅप प्लेस्टोर डाउनलोड इन्स्टॉल",
  fee: "free fee fees commission mofat muft फ्री फी फीस शुल्क कमिशन कमीशन मोफत मुफ्त",
  contact: "number nambar phone mobile contact email नंबर नम्बर फोन मोबाईल मोबाइल संपर्क ईमेल",
  area: "district districts jilha jilhe jilhyat jilhyaat jila jile zila zile जिल्हा जिल्हे जिल्ह्यात जिल्ह्यांत जिला जिले जिलों",
  service: "service services seva सेवा सर्विस",
  // The farm work in WORKS is made of these.
  cotton: "cotton kapus kapas कापूस कापसाची कपास",
  pick: "picking vechni vechani vechayla vechnyasathi chunai todai वेचणी वेचायला वेचणीचा चुनाई तुड़ाई",
  weed: "weeding nindni nindani nindai khurpani khurapni nirai निंदणी निंदाई खुरपणी निराई",
  rice: "rice paddy bhat dhan भात धान",
  transplant: "transplanting lavni lavani lagvad ropai ropni लावणी लागवड रोपाई रोपणी",
  soybean: "soybean soyabean soyabin सोयाबीन",
  harvest: "harvesting harvest kapni kapani katai songni kadhni कापणी कटाई सोंगणी काढणी",
  spray: "spray spraying favarni phavarni chhidkav फवारणी छिड़काव",
  sow: "sowing perni pernee buai buvai पेरणी बुवाई बुआई",
  tractor: "tractor ट्रॅक्टर ट्रैक्टर",
} as const;
type Tag = keyof typeof WORDS;

/** Evens out spelling: kaam/kam, mazdoor/majdur, booking/buking. "app" keeps its pp, as "aap" means "you". */
function normalize(text: string) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\u093c]/g, "")
    .replace(/अॅ/g, "ॲ")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/z/g, "j")
    .replace(/w/g, "v")
    .replace(/([a-oq-z])\1+/g, "$1");
}

const TAG_OF = new Map(
  (Object.keys(WORDS) as Tag[]).flatMap((tag) => WORDS[tag].split(" ").map((word) => [normalize(word), tag] as const)),
);

/** The topics in a message, or null when it has a word or a number the lists do not know. */
function tagsOf(text: string): Set<Tag> | null {
  if (/\p{N}/u.test(text)) return null;
  const tags = new Set<Tag>();
  let known = false;
  for (const word of normalize(text).split(/[^\p{L}\p{M}]+/u)) {
    if (!word) continue;
    const tag = TAG_OF.get(word);
    if (!tag) return null;
    known = true;
    if (tag !== "filler") tags.add(tag);
  }
  return known ? tags : null;
}

const PER_DAY: Text = ["रोज", "per day", "प्रति दिन", "per day", "per day"];

/** `price` is the exact name used under RATES in the system prompt. */
const WORKS: { tags: Tag[]; price: string; name: Text; unit: Text }[] = [
  { tags: ["cotton", "pick"], price: "cotton picking", name: ["कापूस वेचणी", "Kapus vechni", "कपास चुनाई", "Kapas chunai", "Cotton picking"], unit: ["प्रति किलो", "per kilo", "प्रति किलो", "per kilo", "per kg"] },
  { tags: ["weed"], price: "weeding", name: ["निंदणी", "Nindni", "निंदाई", "Nindai", "Weeding"], unit: PER_DAY },
  { tags: ["rice", "transplant"], price: "rice transplanting", name: ["भात लावणी", "Bhat lavni", "धान रोपाई", "Dhan ropai", "Rice transplanting"], unit: PER_DAY },
  { tags: ["soybean", "harvest"], price: "soybean harvesting", name: ["सोयाबीन कापणी", "Soybean kapni", "सोयाबीन कटाई", "Soybean katai", "Soybean harvesting"], unit: PER_DAY },
  { tags: ["harvest"], price: "crop harvesting", name: ["पीक कापणी", "Pik kapni", "फसल कटाई", "Fasal katai", "Crop harvesting"], unit: PER_DAY },
  { tags: ["sow"], price: "seed sowing", name: ["पेरणी", "Perni", "बुवाई", "Buvai", "Sowing"], unit: PER_DAY },
  { tags: ["spray"], price: "pesticide spraying", name: ["फवारणी", "Favarni", "छिड़काव", "Chhidkav", "Spraying"], unit: ["प्रति पंप", "per pump", "प्रति पंप", "per pump", "per pump"] },
  { tags: ["tractor"], price: "tractor", name: ["ट्रॅक्टर", "Tractor", "ट्रैक्टर", "Tractor", "Tractor"], unit: PER_DAY },
];
const WORK_TAGS = new Set<Tag>(WORKS.flatMap((work) => work.tags));

/** One rate line, or null when that rate is no longer in the system prompt. */
function rateLine({ price, name, unit }: (typeof WORKS)[number], voice: number) {
  const amount = SYSTEM_PROMPT.match(new RegExp(`[:,] ${price} (₹\\d+)`))?.[1];
  return amount ? `${name[voice]}: ${amount} ${unit[voice]}` : null;
}

const INTRO: Text = [
  "नमस्कार! मी MajurBook चा automatic assistant आहे.",
  "Namaskar! Mi MajurBook cha automatic assistant ahe.",
  "नमस्ते! मैं MajurBook का automatic assistant हूँ।",
  "Namaste! Main MajurBook ka automatic assistant hoon.",
  "Hello! I am MajurBook's automatic assistant.",
];

const RATE_NOTE: Text = [
  "हे नेहमीचे दर आहेत. अंतिम दर शेतकरी आणि मजूर मिळून ठरवतात.",
  "He nehmiche rate ahet. Final rate shetkari ani majur milun tharavtat.",
  "ये आम तौर के रेट हैं। आखिरी रेट किसान और मजदूर मिलकर तय करते हैं।",
  "Ye aam taur ke rate hain. Final rate kisan aur majdoor milkar tay karte hain.",
  "These are the usual rates. The farmer and the worker agree on the final rate.",
];

const ANSWERS = {
  greeting: [
    "तुम्हाला शेतीसाठी मजूर हवेत, की तुम्ही काम शोधत आहात?",
    "Tumhala shetisathi majur havet, ki tumhi kaam shodhat ahat?",
    "आपको खेत के लिए मजदूर चाहिए, या आप काम ढूंढ रहे हैं?",
    "Aapko khet ke liye majdoor chahiye, ya aap kaam dhundh rahe hain?",
    "Do you need workers for your farm, or are you looking for work?",
  ],
  thanks: [
    "धन्यवाद! आणखी काही मदत हवी असल्यास इथे लिहा. 🙏",
    "Dhanyavad! Ankhi kahi madat havi aslyas ithe liha. 🙏",
    "धन्यवाद! और कोई मदद चाहिए तो यहाँ लिखिए। 🙏",
    "Dhanyavad! Aur koi madad chahiye to yahan likhiye. 🙏",
    "Thank you! Write here if you need any more help. 🙏",
  ],
  about: [
    "MajurBook वर महाराष्ट्रातील शेतकरी जवळच्या मजुरांना थेट काम देऊ शकतात, मध्यस्थाशिवाय. सध्या मजूर फक्त नागपूर आणि चंद्रपूर जिल्ह्यात आहेत. वेबसाइट: https://majurbook.com",
    "MajurBook var Maharashtratil shetkari javalchya majurana thet kaam deu shaktat, madhyasthashivay. Sadhya majur fakt Nagpur ani Chandrapur jilhyat ahet. Website: https://majurbook.com",
    "MajurBook पर महाराष्ट्र के किसान पास के मजदूरों को सीधे काम दे सकते हैं, बिना बिचौलिए के। अभी मजदूर सिर्फ नागपुर और चंद्रपुर जिले में हैं। वेबसाइट: https://majurbook.com",
    "MajurBook par Maharashtra ke kisan paas ke majdooron ko seedhe kaam de sakte hain, bina bichauliye ke. Abhi majdoor sirf Nagpur aur Chandrapur jile mein hain. Website: https://majurbook.com",
    "MajurBook connects farmers in Maharashtra directly with workers near their village, without a middleman. Workers are available only in Nagpur and Chandrapur districts right now. Website: https://majurbook.com",
  ],
  askWork: [
    "हो, मदत करतो. कोणत्या कामासाठी मजूर हवेत?",
    "Ho, madat karto. Kontya kamasathi majur havet?",
    "जी, मदद करता हूँ। किस काम के लिए मजदूर चाहिए?",
    "Ji, madad karta hoon. Kis kaam ke liye majdoor chahiye?",
    "Yes, I can help. What work do you need workers for?",
  ],
  askPlace: [
    "हो, मदत करतो. तुमचं गाव, तालुका आणि जिल्हा कोणता?",
    "Ho, madat karto. Tumcha gaon, taluka ani jilha konta ahe?",
    "जी, मदद करता हूँ। आपका गाँव, तालुका और जिला कौन सा है?",
    "Ji, madad karta hoon. Aapka gaon, taluka aur jila kaun sa hai?",
    "Yes, I can help. Which village, taluka and district are you in?",
  ],
  book: [
    "मजूर बुक करण्यासाठी https://majurbook.com/booking उघडा. गाव, काम, तारीख आणि मजुरांची संख्या भरून विनंती पाठवा. मजुराने स्वीकारल्यावरच बुकिंग पक्की होते. सध्या मजूर फक्त नागपूर आणि चंद्रपूर जिल्ह्यात आहेत.",
    "Majur book karnyasathi https://majurbook.com/booking ughda. Gaon, kaam, tarikh ani majuranchi sankhya bharun request pathva. Majurane accept kelyavarach booking pakki hote. Sadhya majur fakt Nagpur ani Chandrapur jilhyat ahet.",
    "मजदूर बुक करने के लिए https://majurbook.com/booking खोलिए। गाँव, काम, तारीख और मजदूरों की संख्या भरकर रिक्वेस्ट भेजिए। मजदूर के स्वीकार करने पर ही बुकिंग पक्की होती है। अभी मजदूर सिर्फ नागपुर और चंद्रपुर जिले में हैं।",
    "Majdoor book karne ke liye https://majurbook.com/booking kholiye. Gaon, kaam, tarikh aur majdooron ki sankhya bharkar request bhejiye. Majdoor ke accept karne par hi booking pakki hoti hai. Abhi majdoor sirf Nagpur aur Chandrapur jile mein hain.",
    "To book workers, open https://majurbook.com/booking. Fill in the village, work, date and number of workers, and send the request. It is confirmed only when a worker accepts. Workers are available only in Nagpur and Chandrapur districts right now.",
  ],
  register: [
    "काम मिळवण्यासाठी इथे मोफत नोंदणी करा: https://majurbook.com/register-worker\nनोंदणीनंतर जवळचे शेतकरी तुम्हाला कामाची विनंती पाठवू शकतात. नागपूर आणि चंद्रपूरच्या बाहेर सध्या काम कमी असू शकते.",
    "Kaam milavnyasathi ithe mofat nondani kara: https://majurbook.com/register-worker\nNondani nantar javalche shetkari tumhala kamachi request pathvu shaktat. Nagpur ani Chandrapur chya baher sadhya kaam kami asu shakte.",
    "काम पाने के लिए यहाँ मुफ्त रजिस्टर कीजिए: https://majurbook.com/register-worker\nउसके बाद पास के किसान आपको काम की रिक्वेस्ट भेज सकते हैं। नागपुर और चंद्रपुर के बाहर अभी काम कम हो सकता है।",
    "Kaam paane ke liye yahan muft register kijiye: https://majurbook.com/register-worker\nUske baad paas ke kisan aapko kaam ki request bhej sakte hain. Nagpur aur Chandrapur ke bahar abhi kaam kam ho sakta hai.",
    "To get work, register free here: https://majurbook.com/register-worker\nFarmers nearby can then send you work requests. There may be little work outside Nagpur and Chandrapur right now.",
  ],
  app: [
    "Android ॲप अजून Play Store वर आलेले नाही, आणि तारीख ठरलेली नाही. तोपर्यंत https://majurbook.com वापरा. ते फोनच्या ब्राउझरमध्ये चालते, काहीही इन्स्टॉल करावे लागत नाही.",
    "Android app ajun Play Store var alela nahi, ani tarikh tharleli nahi. Toparyant https://majurbook.com vapra. Te phone chya browser madhe chalte, kahihi install karave lagat nahi.",
    "Android ऐप अभी Play Store पर नहीं आया है, और तारीख तय नहीं है। तब तक https://majurbook.com इस्तेमाल कीजिए। यह फोन के ब्राउज़र में चलता है, कुछ इंस्टॉल नहीं करना पड़ता।",
    "Android app abhi Play Store par nahi aaya hai, aur tarikh tay nahi hai. Tab tak https://majurbook.com istemal kijiye. Yeh phone ke browser mein chalta hai, kuch install nahi karna padta.",
    "The Android app is not on the Play Store yet, and the date is not fixed. Until then, use https://majurbook.com. It works in your phone's browser, with nothing to install.",
  ],
  fee: [
    "MajurBook सध्या शेतकरी किंवा मजूर कोणाकडूनही शुल्क घेत नाही. नोंदणी मोफत आहे. मजुरी शेतकरी थेट मजुराला देतो.",
    "MajurBook sadhya shetkari kiva majur konakadunhi fee ghet nahi. Nondani mofat ahe. Majuri shetkari thet majurala deto.",
    "MajurBook अभी किसान या मजदूर किसी से भी फीस नहीं लेता। रजिस्ट्रेशन मुफ्त है। मजदूरी किसान सीधे मजदूर को देता है।",
    "MajurBook abhi kisan ya majdoor kisi se bhi fees nahi leta. Registration muft hai. Majdoori kisan seedhe majdoor ko deta hai.",
    "MajurBook takes no fee today, from farmers or workers. Registering is free. The farmer pays the worker's wage directly.",
  ],
  contact: [
    "फोन (फक्त कॉलसाठी): +91 96734 37109\nईमेल: majurbook@gmail.com",
    "Phone (fakt call sathi): +91 96734 37109\nEmail: majurbook@gmail.com",
    "फोन (सिर्फ कॉल के लिए): +91 96734 37109\nईमेल: majurbook@gmail.com",
    "Phone (sirf call ke liye): +91 96734 37109\nEmail: majurbook@gmail.com",
    "Phone (calls only): +91 96734 37109\nEmail: majurbook@gmail.com",
  ],
  area: [
    "सध्या मजूर फक्त नागपूर आणि चंद्रपूर जिल्ह्यात उपलब्ध आहेत, आणि प्रत्येक गावात नाहीत. इतर जिल्ह्यांत सेवा अजून सुरू झालेली नाही.",
    "Sadhya majur fakt Nagpur ani Chandrapur jilhyat available ahet, ani pratyek gavat nahit. Itar jilhyat seva ajun suru zaleli nahi.",
    "अभी मजदूर सिर्फ नागपुर और चंद्रपुर जिले में उपलब्ध हैं, और हर गाँव में नहीं हैं। बाकी जिलों में सेवा अभी शुरू नहीं हुई है।",
    "Abhi majdoor sirf Nagpur aur Chandrapur jile mein available hain, aur har gaon mein nahi hain. Baaki jilon mein seva abhi shuru nahi hui hai.",
    "Workers are available only in Nagpur and Chandrapur districts right now, and not in every village. MajurBook has not started in other districts yet.",
  ],
} satisfies Record<string, Text>;

/**
 * Which topics lead to which answer. The message must have all of `all`, one of
 * `any` when given, and nothing outside `all`, `any` and `also`. `start` rules
 * only apply while the person has said nothing but greetings so far.
 */
const RULES: { answer: keyof typeof ANSWERS; all: Tag[]; any?: Tag[]; also?: Tag[]; start?: true }[] = [
  { answer: "greeting", all: [], any: ["greet", "help"], also: ["brand", "want"], start: true },
  { answer: "thanks", all: ["thanks"], also: ["brand"] },
  { answer: "about", all: ["brand"], also: ["greet"] },
  { answer: "askWork", all: ["worker", "want"], also: ["greet", "brand", "where"], start: true },
  { answer: "book", all: ["book"], any: ["how", "todo"], also: ["worker", "greet", "brand", "where"] },
  { answer: "register", all: ["register"], also: ["how", "todo", "want", "job", "worker", "where", "greet", "brand"] },
  { answer: "register", all: ["job", "want"], also: ["where", "greet", "brand"] },
  { answer: "app", all: ["app"], also: ["how", "todo", "want", "where", "greet", "brand"] },
  { answer: "fee", all: ["fee"], also: ["register", "greet", "brand"] },
  { answer: "contact", all: ["contact"], also: ["want", "help", "greet", "brand"] },
  { answer: "area", all: ["area"], any: ["which", "where"], also: ["service", "greet", "brand"] },
  { answer: "area", all: ["service", "where"], also: ["greet", "brand"] },
];

const onlyHas = (tags: Set<Tag>, allowed: Tag[]) => [...tags].every((tag) => allowed.includes(tag));
const isGreeting = (text: string) => {
  const tags = tagsOf(text);
  return !!tags?.size && onlyHas(tags, ["greet", "help", "brand", "want"]) && (tags.has("greet") || tags.has("help"));
};

/** The ready answer for the last message, without the introduction. */
function findAnswer(tags: Set<Tag>, voice: number, earlier: string[]): string | null {
  const isStart = earlier.every(isGreeting);
  const workTags = [...tags].filter((tag) => WORK_TAGS.has(tag));
  const rest = new Set([...tags].filter((tag) => !WORK_TAGS.has(tag)));
  const work = WORKS.find(({ tags: t }) => t.length === workTags.length && t.every((tag) => tags.has(tag)));
  if (workTags.length && !work) return null;

  if (tags.has("rate")) {
    if (!onlyHas(rest, ["rate", "greet", "brand", "worker"])) return null;
    if (work) {
      const line = rateLine(work, voice);
      return line && `${line}. ${RATE_NOTE[voice]}`;
    }
    // Someone who already told their work wants that rate, not the whole list.
    if (!isStart) return null;
    const lines = WORKS.map((w) => rateLine(w, voice)).filter(Boolean);
    return lines.length ? `${lines.join("\n")}\n${RATE_NOTE[voice]}` : null;
  }
  if (work) {
    const asksWorkers = rest.has("worker") && rest.has("want") && onlyHas(rest, ["worker", "want", "greet", "brand"]);
    return asksWorkers && isStart ? ANSWERS.askPlace[voice] : null;
  }
  const rule = RULES.find(
    ({ all, any, also = [], start }) =>
      all.every((tag) => tags.has(tag)) &&
      (!any || any.some((tag) => tags.has(tag))) &&
      onlyHas(tags, [...all, ...(any ?? []), ...also]) &&
      (!start || isStart),
  );
  return rule ? ANSWERS[rule.answer][voice] : null;
}

/** A ready answer to the newest message, or null when the AI should answer. */
export function quickAnswer(history: History): string | null {
  const last = history.at(-1);
  if (last?.role !== "user") return null;
  const tags = tagsOf(last.content);
  if (!tags?.size) return null;

  // Earlier messages still waiting for an answer need the AI, which answers all of them at once.
  const before = history.slice(0, -1);
  const answered = before.findLastIndex((m) => m.role === "assistant");
  if (!before.slice(answered + 1).every((m) => isGreeting(m.content))) return null;

  const { language, latin } = detectLanguage(history) ?? { language: "Marathi", latin: false };
  const voice = language === "English" ? 4 : (language === "Marathi" ? 0 : 2) + (latin ? 1 : 0);
  const answer = findAnswer(tags, voice, before.filter((m) => m.role === "user").map((m) => m.content));
  if (!answer) return null;
  // Asked again after the same ready answer: it did not help, so let the AI try.
  if (before.some((m) => m.role === "assistant" && m.content.includes(answer))) return null;
  return answered < 0 ? `${INTRO[voice]} ${answer}` : answer;
}
