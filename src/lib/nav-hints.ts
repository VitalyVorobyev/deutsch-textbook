/**
 * What a page is for, as the `title` tooltip of the navigation link that leads to it.
 *
 * These were standing descriptions under each page's H1 — a line of explanation the learner read
 * on every visit, beneath a heading that only repeated the tab they had just clicked. A page
 * header now says only what the navigation does not (docs/overview.md, "Page chrome"), and the
 * description moved here, where it answers the question before the click rather than after it.
 *
 * Explanation-language text, so it follows Lernsprache rather than the pinned German chrome: the
 * links carry every half as `data-hint-*` attributes and `applyHints` sets `title` from the
 * active one — again on `da:langchange`, so a switch needs no reload. Every hint has all four
 * halves (tests/explanation-languages.test.ts); a link without one still falls back to EN. Touch
 * devices never show a `title`; what they lose is exactly what was judged not worth a line of
 * screen.
 */

export interface Hint {
  en: string;
  ru: string;
  uk: string;
  de: string;
}

export const NAV_HINTS = {
  themen: {
    en: 'Your course path — continue clearly, explore freely.',
    ru: 'Ваш учебный путь: понятный следующий шаг и свободный выбор тем.',
    uk: 'Ваш навчальний шлях — чіткий наступний крок і вільний вибір тем.',
    de: 'Dein Lernweg: ein klarer nächster Schritt, und jedes Thema bleibt frei wählbar.',
  },
  entdecken: {
    en: 'German worth reading for its own sake: places, people, documents and stories. Optional, with no completion bar and no review debt.',
    ru: 'Немецкий, который интересен сам по себе: места, люди, документы и истории. Всё необязательно — без шкалы прохождения и долгов по повторению.',
    uk: "Німецька, яку варто читати заради неї самої: місця, люди, документи та історії. Усе необов'язкове — без шкали проходження й боргів із повторення.",
    de: 'Deutsch, das sich um seiner selbst willen zu lesen lohnt: Orte, Menschen, Dokumente und Geschichten. Freiwillig, ohne Fortschrittsbalken und ohne fällige Wiederholungen.',
  },
  referenz: {
    en: 'Compact lookup pages. Opening them does not change mastery or progress.',
    ru: 'Краткие справочные страницы. Их просмотр не влияет на освоение тем и прогресс.',
    uk: 'Компактні довідкові сторінки. Їхній перегляд не впливає на опанування тем і прогрес.',
    de: 'Kurze Nachschlageseiten. Was du hier liest, ändert weder deinen Lernstand noch deinen Fortschritt.',
  },
  fortschritt: {
    en: 'Your activity, evidence, and vocabulary mastery for this profile — all stored in this browser.',
    ru: 'Ваша активность, результаты и владение словарём по этому профилю — всё хранится в этом браузере.',
    uk: 'Ваша активність, результати та володіння словником у цьому профілі — усе зберігається в цьому браузері.',
    de: 'Deine Aktivität, deine Ergebnisse und dein Wortschatz in diesem Profil — alles in diesem Browser gespeichert.',
  },
  karten: {
    en: 'All your flashcards: words in both directions, the forms and patterns of words you already know, and every deck.',
    ru: 'Все ваши карточки: слова в обоих направлениях, формы и конструкции уже знакомых слов и все колоды.',
    uk: 'Усі ваші картки: слова в обох напрямках, форми й конструкції вже знайомих слів і всі колоди.',
    de: 'Alle deine Karten: Wörter in beide Richtungen, Formen und Muster von Wörtern, die du schon kennst, und alle Decks.',
  },
  woerter: {
    en: 'Words across all decks, in both directions, some of them by ear — due cards first, then a few new ones.',
    ru: 'Слова из всех колод в обоих направлениях, часть — на слух. Сначала карточки к повторению, затем немного новых.',
    uk: 'Слова з усіх колод в обох напрямках, частина — на слух. Спершу картки до повторення, потім кілька нових.',
    de: 'Wörter aus allen Decks in beide Richtungen, manche zum Hören — zuerst die fälligen Karten, dann ein paar neue.',
  },
  formen: {
    en: 'Typed from memory: the forms of words you already produce (a noun’s plural, a strong verb’s Präsens, Präteritum and Perfekt), and fixed patterns in a sentence — which preposition a verb takes, which verb goes with a noun, set phrases. Only due cards and a few new ones a day.',
    ru: 'Набираете по памяти: формы слов, которые вы уже пишете сами (множественное число существительного, Präsens, Präteritum и Perfekt сильного глагола), и устойчивые конструкции в предложении — какой предлог требует глагол, какой глагол сочетается с существительным, готовые фразы. Только карточки к повторению и несколько новых в день.',
    uk: 'Набираєте з пам’яті: форми слів, які ви вже пишете самі (множину іменника, Präsens, Präteritum і Perfekt сильного дієслова), і сталі конструкції в реченні — якого прийменника вимагає дієслово, яке дієслово поєднується з іменником, готові фрази. Лише картки до повторення й кілька нових на день.',
    de: 'Aus dem Gedächtnis getippt: die Formen von Wörtern, die du schon selbst verwendest (der Plural eines Nomens, Präsens, Präteritum und Perfekt eines starken Verbs), und feste Muster im Satz — welche Präposition ein Verb verlangt, welches Verb zu einem Nomen gehört, feste Wendungen. Nur fällige Karten und ein paar neue am Tag.',
  },
  training: {
    en: 'A mixed session across all topics — constantly switching rules forces you to recognize which one applies, something practicing one topic at a time never trains.',
    ru: 'Смешанная тренировка по всем темам — постоянная смена правил учит распознавать, какое из них применить; при отработке тем по отдельности этот навык не развивается.',
    uk: 'Змішане заняття за всіма темами — постійна зміна правил змушує розпізнавати, яке з них застосувати; відпрацювання однієї теми за раз цієї навички не тренує.',
    de: 'Gemischtes Training über alle Themen: Weil die Regeln ständig wechseln, musst du jedes Mal erkennen, welche gerade gilt — das lernst du nicht, wenn du immer nur ein Thema übst.',
  },
  pruefung: {
    en: 'Exam preparation: practice sets of our own in the exam format for A1, A2, B1 and B2, the official Goethe practice sets as timed runs where this device has them, and the Leben in Deutschland test. Results are for calibration and never change mastery.',
    ru: 'Подготовка к экзаменам: собственные задания в формате экзамена для A1, A2, B1 и B2, официальные тренировочные комплекты Гёте на время, если они есть на этом устройстве, и тест Leben in Deutschland. Результаты нужны для самооценки и не влияют на освоение тем.',
    uk: 'Підготовка до іспитів: власні завдання у форматі іспиту для A1, A2, B1 і B2, офіційні тренувальні комплекти Ґете на час, якщо вони є на цьому пристрої, і тест Leben in Deutschland. Результати потрібні для самооцінки й не впливають на опанування тем.',
    de: 'Prüfungsvorbereitung: eigene Übungen im Prüfungsformat für A1, A2, B1 und B2, die offiziellen Goethe-Übungssätze mit Zeitlimit, wenn sie auf diesem Gerät liegen, und der Test „Leben in Deutschland“. Die Ergebnisse dienen der Selbsteinschätzung und ändern nie den Lernstand.',
  },
  // The hub card's short name ("Leben in D.") is abbreviated, so its hint spells the name out.
  leben: {
    en: 'Leben in Deutschland: practice for the citizenship test and the “Leben in Deutschland” test.',
    ru: 'Leben in Deutschland: подготовка к тесту на гражданство и тесту «Leben in Deutschland».',
    uk: 'Leben in Deutschland: підготовка до тесту на громадянство й тесту «Leben in Deutschland».',
    de: 'Leben in Deutschland: Vorbereitung auf den Einbürgerungstest und den Test „Leben in Deutschland“.',
  },
} as const satisfies Record<string, Hint>;

export type HintKey = keyof typeof NAV_HINTS;

/** The attributes a navigation link carries for `applyHints` — spread onto the element. */
export function hintAttrs(key: HintKey | undefined): Record<string, string> {
  if (!key) return {};
  const hint = NAV_HINTS[key];
  return {
    'data-hint-en': hint.en,
    'data-hint-ru': hint.ru,
    'data-hint-uk': hint.uk,
    'data-hint-de': hint.de,
  };
}

/** Sets each hinted element's `title` to its half in `lang`, or to EN when it has none. */
export function applyHints(root: ParentNode, lang: string | undefined): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-hint-en]')) {
    const own = lang ? el.getAttribute(`data-hint-${lang}`) : null;
    el.title = own || el.getAttribute('data-hint-en') || '';
  }
}
