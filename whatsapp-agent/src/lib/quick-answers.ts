import { chosenLanguage, detectLanguage } from "@/lib/language-hint";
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

/**
 * Options the customer picks from, also understood when typed. With `button`
 * they are a list that opens from that button; without it, up to 3 buttons.
 */
export type Menu = { body: string; button?: string; options: string[] };

/**
 * `text` is what the dashboard and the AI see. `handOver` leaves the chat to a
 * person afterwards. A reaction is an emoji on the customer's message: WhatsApp
 * does not count it, so it saves one of the month's free messages.
 */
export type QuickReply = { text: string; menu?: Menu; handOver?: boolean } | { reaction: string };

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
  menu: "menu option options मेनू मेन्यू पर्याय विकल्प",
  help: "help madat madad sahayata मदत मदद सहायता",
  brand: "majurbook मजूरबुक मजुरबुक मजदूरबुक",
  want:
    "need want required pahije pahijet pahijen payje payjet paije havet hava havi lagtil chahiye chaiye chahie chahiy milel miltil milega milenge miltat " +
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
/** More lines for the full rate list. The words of these works are not in WORDS, so questions about one go to the AI. */
const MORE_RATES: Omit<(typeof WORKS)[number], "tags">[] = [
  { price: "general farm labour", name: ["शेतमजुरी", "Shet majuri", "खेत मजदूरी", "Khet majdoori", "General farm work"], unit: PER_DAY },
  { price: "chilli picking", name: ["मिरची तोडणी", "Mirchi todni", "मिर्च तुड़ाई", "Mirch tudai", "Chilli picking"], unit: ["प्रति किलो", "per kilo", "प्रति किलो", "per kilo", "per kg"] },
  { price: "onion harvesting", name: ["कांदा काढणी", "Kanda kadhni", "प्याज खुदाई", "Pyaz khudai", "Onion harvesting"], unit: PER_DAY },
  { price: "sugarcane cutting", name: ["ऊस तोडणी", "Us todni", "गन्ना कटाई", "Ganna katai", "Sugarcane cutting"], unit: ["प्रति टन", "per ton", "प्रति टन", "per ton", "per tonne"] },
  { price: "fertilizer application", name: ["खत टाकणे", "Khat takne", "खाद डालना", "Khad dalna", "Fertilizer application"], unit: ["प्रति बॅग", "per bag", "प्रति बोरी", "per bag", "per bag"] },
  { price: "harvester", name: ["हार्वेस्टर", "Harvester", "हार्वेस्टर", "Harvester", "Harvester"], unit: ["प्रति एकर", "per acre", "प्रति एकड़", "per acre", "per acre"] },
];
const WORK_TAGS = new Set<Tag>(WORKS.flatMap((work) => work.tags));

/** One rate line, or null when that rate is no longer in the system prompt. */
function rateLine({ price, name, unit }: (typeof MORE_RATES)[number], voice: number) {
  const amount = SYSTEM_PROMPT.match(new RegExp(`[:,] ${price} (₹\\d+)`))?.[1];
  return amount ? `${name[voice]}: ${amount} ${unit[voice]}` : null;
}

const rateList = (voice: number) => {
  const lines = [...WORKS, ...MORE_RATES].map((work) => rateLine(work, voice)).filter(Boolean);
  return lines.length ? `${lines.join("\n")}\n${RATE_NOTE[voice]}` : null;
};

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
  choose: [
    "खालील बटण दाबून निवडा, किंवा तुमचा प्रश्न इथे लिहा.",
    "Khalche button dabun nivda, kiva tumcha prashna ithe liha.",
    "नीचे का बटन दबाकर चुनिए, या अपना सवाल यहाँ लिखिए।",
    "Neeche ka button dabakar chuniye, ya apna sawaal yahan likhiye.",
    "Tap the button below to choose, or type your question here.",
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
  cancel: [
    "बुकिंग रद्द करायची असल्यास शक्य तितक्या लवकर करा आणि मजुराला कळवा. या चॅटमधून बुकिंग रद्द होत नाही. अडचण आल्यास कॉल करा: +91 96734 37109",
    "Booking radd karaychi aslyas shakya titkya lavkar kara ani majurala kalva. Ya chat madhun booking radd hot nahi. Adchan alyas call kara: +91 96734 37109",
    "बुकिंग रद्द करनी हो तो जितनी जल्दी हो सके कीजिए और मजदूर को बता दीजिए। इस चैट से बुकिंग रद्द नहीं होती। दिक्कत आए तो कॉल कीजिए: +91 96734 37109",
    "Booking radd karni ho to jitni jaldi ho sake kijiye aur majdoor ko bata dijiye. Is chat se booking radd nahi hoti. Dikkat aaye to call kijiye: +91 96734 37109",
    "To cancel a booking, do it as early as possible and tell the worker. Bookings cannot be cancelled in this chat. If you have trouble, call +91 96734 37109",
  ],
  team: [
    "MajurBook टीम हे चॅट पाहील. तुमची अडचण आणि गाव इथे लिहा. कॉलसाठी: +91 96734 37109",
    "MajurBook team he chat pahil. Tumchi adchan ani gaon ithe liha. Call sathi: +91 96734 37109",
    "MajurBook टीम यह चैट देखेगी। अपनी दिक्कत और गाँव यहाँ लिखिए। कॉल के लिए: +91 96734 37109",
    "MajurBook team yeh chat dekhegi. Apni dikkat aur gaon yahan likhiye. Call ke liye: +91 96734 37109",
    "The MajurBook team will look at this chat. Write your problem and village here. To call: +91 96734 37109",
  ],
} satisfies Record<string, Text>;

const MENU_BUTTON: Text = ["पर्याय निवडा", "Paryay nivda", "विकल्प चुनें", "Option chunein", "Choose an option"];

/**
 * The options, each answered in full with one message. WhatsApp allows 10
 * options of up to 24 characters. No title may repeat in another language: the
 * title a customer sends back tells which language to answer in.
 */
const OPTIONS: { answer: keyof typeof ANSWERS | "rates" | "language"; title: Text }[] = [
  { answer: "book", title: ["मजूर हवेत", "Majur havet", "मजदूर चाहिए", "Majdoor chahiye", "Book workers"] },
  { answer: "rates", title: ["मजुरीचे दर", "Majuriche dar", "मजदूरी के रेट", "Majdoori ke rate", "Wage rates"] },
  { answer: "register", title: ["मला काम हवे", "Mala kaam have", "मुझे काम चाहिए", "Mujhe kaam chahiye", "I need work"] },
  { answer: "area", title: ["सेवा कुठे आहे?", "Seva kuthe ahe?", "सेवा कहाँ है?", "Seva kahan hai?", "Where is it available?"] },
  { answer: "fee", title: ["फी किती आहे?", "Fee kiti ahe?", "फीस कितनी है?", "Fees kitni hai?", "What is the fee?"] },
  { answer: "app", title: ["ॲप कुठे मिळेल?", "App kuthe milel?", "ऐप कहाँ मिलेगा?", "App kahan milega?", "Where is the app?"] },
  { answer: "cancel", title: ["बुकिंग रद्द करणे", "Booking radd karne", "बुकिंग रद्द करना", "Booking radd karna", "Cancel a booking"] },
  { answer: "language", title: ["भाषा बदला", "Bhasha badla", "भाषा बदलें", "Bhasha badlein", "Change language"] },
  { answer: "team", title: ["टीमशी बोलायचे आहे", "Team shi bolayche ahe", "टीम से बात करनी है", "Team se baat karni hai", "Talk to the team"] },
];

/** The option a message names, exactly as in the menu. */
function optionOf(text: string) {
  const wanted = text.trim().toLowerCase();
  for (const { answer, title } of OPTIONS) {
    const voice = title.findIndex((t) => t.toLowerCase() === wanted);
    if (voice >= 0) return { answer, voice };
  }
  return null;
}

const withMenu = (menu: Menu): QuickReply => ({
  text: `${menu.body}\n\n${menu.options.map((o) => `▸ ${o}`).join("\n")}`,
  menu,
});

const menuReply = (voice: number, intro: string) =>
  withMenu({
    body: `${intro}${ANSWERS.greeting[voice]} ${ANSWERS.choose[voice]}`,
    button: MENU_BUTTON[voice],
    options: OPTIONS.map(({ title }) => title[voice]),
  });

const ASK_LANGUAGE = "भाषा निवडा • भाषा चुनिए • Choose your language";
const languageReply = (intro: string) => withMenu({ body: `${intro}${ASK_LANGUAGE}`, options: ["मराठी", "हिंदी", "English"] });
/** The buttons are in these scripts, whatever letters the person used before. */
const VOICE_OF_CHOICE = { Marathi: 0, Hindi: 2, English: 4 };
const asksLanguage = (text: string) => /^(language|bhasha|भाषा)[\s?.!]*$/iu.test(text.trim());

/**
 * Which topics lead to which answer. The message must have all of `all`, one of
 * `any` when given, and nothing outside `all`, `any` and `also`. `start` rules
 * only apply while the person has said nothing but greetings so far.
 */
const RULES: { answer: keyof typeof ANSWERS; all: Tag[]; any?: Tag[]; also?: Tag[]; start?: true }[] = [
  { answer: "greeting", all: [], any: ["greet", "help"], also: ["brand", "want"], start: true },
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
const isThanks = (text: string) => {
  const tags = tagsOf(text);
  return !!tags?.has("thanks") && onlyHas(tags, ["thanks", "brand"]);
};
/** "Ok", "thik ahe": nothing to answer, unless it answers a question. */
const isOk = (text: string) =>
  /^(ok|okay|okk|k|thik|theek|thike|theekay|accha|acha|achha|barobar|ठीक|ओके|अच्छा|बरं|बरोबर)( (hai|he|ahe|aahe|है|आहे))?[\s.!👍🙏]*$/iu.test(text.trim());
const isGreeting = (text: string) => {
  const tags = tagsOf(text);
  return !!tags?.size && onlyHas(tags, ["greet", "help", "brand", "want"]) && (tags.has("greet") || tags.has("help"));
};

/** Picked from a menu or asking for one, so it says nothing about the person's own work. */
const isChoice = (text: string) =>
  !!optionOf(text) || !!chosenLanguage(text) || asksLanguage(text) || !!tagsOf(text)?.has("menu");

/** The ready answer for the last message, without the introduction. */
function findAnswer(tags: Set<Tag>, voice: number, earlier: string[]): string | null {
  const isStart = earlier.every((text) => isGreeting(text) || isChoice(text));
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
    return rateList(voice);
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

/**
 * Language and letters to answer in, or null when nothing shows them. What the
 * person picked with a button holds until they write in a clear language: "hello"
 * after choosing हिंदी must not turn the menu into English letters.
 */
function voiceOf(history: History): number | null {
  const picked = history.findLastIndex((m) => m.role === "user" && (chosenLanguage(m.content) || optionOf(m.content)));
  const written = detectLanguage(history.slice(picked + 1));
  if (written) return written.language === "English" ? 4 : (written.language === "Marathi" ? 0 : 2) + (written.latin ? 1 : 0);
  if (picked < 0) return null;
  const chosen = chosenLanguage(history[picked].content);
  return chosen ? VOICE_OF_CHOICE[chosen] : (optionOf(history[picked].content)?.voice ?? null);
}

/** A ready answer to the newest message, or null when the AI should answer. */
export function quickAnswer(history: History): QuickReply | null {
  const last = history.at(-1);
  if (last?.role !== "user") return null;

  // Earlier messages still waiting for an answer need the AI, which answers all of them at once.
  const before = history.slice(0, -1);
  const answered = before.findLastIndex((m) => m.role === "assistant");
  const settled = (text: string) => isGreeting(text) || isThanks(text) || isOk(text);
  if (!before.slice(answered + 1).every((m) => settled(m.content))) return null;

  const chosen = chosenLanguage(last.content);
  if (chosen) return menuReply(VOICE_OF_CHOICE[chosen], answered < 0 ? `${INTRO[VOICE_OF_CHOICE[chosen]]} ` : "");
  if (asksLanguage(last.content)) return languageReply(answered < 0 ? `${INTRO[0]}\n\n` : "");

  const option = optionOf(last.content);
  if (option) {
    const { answer, voice } = option;
    if (answer === "language") return languageReply(answered < 0 ? `${INTRO[voice]}\n\n` : "");
    const text = answer === "rates" ? rateList(voice) : ANSWERS[answer][voice];
    if (!text) return null;
    return { text: answered < 0 ? `${INTRO[voice]} ${text}` : text, handOver: answer === "team" };
  }
  if (isThanks(last.content)) return { reaction: "🙏" };
  if (isOk(last.content)) {
    const asked = answered < 0 || before[answered].content.includes("?");
    return asked ? null : { reaction: "👍" };
  }

  const tags = tagsOf(last.content);
  if (!tags?.size) return null;

  const known = voiceOf(history);
  const voice = known ?? 0;
  const menu = () =>
    known !== null ? menuReply(voice, answered < 0 ? `${INTRO[voice]} ` : "") : languageReply(answered < 0 ? `${INTRO[voice]}\n\n` : "");
  if (tags.has("menu")) return onlyHas(tags, ["menu", "greet", "help", "want", "brand"]) ? menu() : null;
  const answer = findAnswer(tags, voice, before.filter((m) => m.role === "user").map((m) => m.content));
  if (!answer) return null;
  if (answer === ANSWERS.greeting[voice]) {
    // Greeted again right after the buttons: maybe they do not show on that phone, so let the AI ask.
    const shown = answered >= 0 && [ASK_LANGUAGE, ...ANSWERS.greeting].some((text) => before[answered].content.includes(text));
    return shown ? null : menu();
  }
  // Asked again after the same ready answer: it did not help, so let the AI try.
  if (before.some((m) => m.role === "assistant" && m.content.includes(answer))) return null;
  return { text: answered < 0 ? `${INTRO[voice]} ${answer}` : answer };
}
