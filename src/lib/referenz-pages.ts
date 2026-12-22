/**
 * The Referenz pages, grouped by the function a page serves (ADR 0001): a flat
 * list is navigable at eight entries and stops being navigable shortly after.
 * Groups and card copy are editorial; the pages themselves derive their
 * taught-in edges from data. The Referenz index prints this list and the course
 * search finds pages by it.
 */
export interface ReferenzCard {
  href: string;
  title: string;
  en: string;
  ru: string;
  uk: string;
  de: string;
}
export interface ReferenzGroup {
  title_de: string;
  en: string;
  ru: string;
  uk: string;
  /** Empty: under `de` the German title above already says it. */
  de: string;
  cards: ReferenzCard[];
}

export const REFERENZ_GROUPS: ReferenzGroup[] = [
  {
    title_de: 'Formen & Paradigmen',
    en: 'Forms and paradigms',
    ru: 'Формы и парадигмы',
    uk: 'Форми та парадигми',
    de: '',
    cards: [
      {
        href: '/referenz/kasus-praepositionen',
        title: 'Kasus & Präpositionen',
        en: 'Articles, pronouns, and case-governing prepositions.',
        ru: 'Артикли, местоимения и управление падежами.',
        uk: 'Артиклі, займенники та прийменники, що керують відмінками.',
        de: 'Artikel, Pronomen und Präpositionen mit ihrem Kasus.',
      },
      {
        href: '/referenz/praepositionen',
        title: 'Präpositionen',
        en: 'Which preposition the place takes, which case follows — plus time, genitive and verb government.',
        ru: 'Какой предлог требует место, какой падеж за ним следует — плюс время, Genitiv и управление глаголов.',
        uk: 'Який прийменник вимагає місце, який відмінок за ним іде — плюс час, Genitiv і керування дієслів.',
        de: 'Welche Präposition der Ort verlangt und welcher Kasus folgt — dazu Zeit, Genitiv und Verben mit fester Präposition.',
      },
      {
        href: '/referenz/zeitformen',
        title: 'Zeitformen & Modus',
        en: 'The whole verb system: six tenses, the moods, the passive — and where the look-alikes come apart.',
        ru: 'Вся глагольная система: шесть времён, наклонения, пассив — и где расходятся похожие формы.',
        uk: 'Уся дієслівна система: шість часів, способи, пасив — і де розходяться схожі форми.',
        de: 'Das ganze Verbsystem: sechs Zeitformen, die Modi, das Passiv — und wo sich die ähnlich aussehenden Formen unterscheiden.',
      },
      {
        href: '/referenz/passiv',
        title: 'Passiv',
        en: 'Every tense, process and state, von or durch, alternatives.',
        ru: 'Все времена, процесс и состояние, von или durch, чем заменить пассив.',
        uk: 'Усі часи, процес і стан, von чи durch, чим замінити пасив.',
        de: 'Alle Zeiten, Vorgang und Zustand, von oder durch, Ersatzformen.',
      },
      {
        href: '/referenz/adjektivendungen',
        title: 'Adjektivendungen & Partizipien',
        en: 'Three tables, plus participles and comparatives.',
        ru: 'Три таблицы, причастия и степени сравнения.',
        uk: 'Три таблиці, дієприкметники й ступені порівняння.',
        de: 'Drei Tabellen, dazu Partizipien und Steigerung.',
      },
      {
        href: '/referenz/verbformen',
        title: 'Stammformen',
        en: 'Present, Präteritum and Perfekt of every verb.',
        ru: 'Настоящее время, Präteritum и Perfekt всех глаголов.',
        uk: 'Теперішній час, Präteritum і Perfekt кожного дієслова.',
        de: 'Präsens, Präteritum und Perfekt jedes Verbs.',
      },
    ],
  },
  {
    title_de: 'Satzbau',
    en: 'Sentence structure',
    ru: 'Строение предложения',
    uk: 'Будова речення',
    de: '',
    cards: [
      {
        href: '/referenz/wortstellung',
        title: 'Wortstellung',
        en: 'Where the verb, the objects, the time and nicht stand.',
        ru: 'Где стоят глагол, дополнения, время и nicht.',
        uk: 'Де стоять дієслово, додатки, час і nicht.',
        de: 'Wo Verb, Objekte, Zeit und nicht stehen.',
      },
      {
        href: '/referenz/satzverbindungen',
        title: 'Satzverbindungen',
        en: 'Logical relations, connector levels and the sentence pattern each one requires.',
        ru: 'Логические связи, уровни связок и требуемая структура предложения.',
        uk: "Логічні зв'язки, рівні сполучників і структура речення, якої вимагає кожен із них.",
        de: 'Logische Beziehungen, die Niveaus der Konnektoren und das Satzmuster, das jeder verlangt.',
      },
      {
        href: '/referenz/da-wo-woerter',
        title: 'Da- & Wo-Wörter',
        en: 'Questions about things, references back, and person alternatives.',
        ru: 'Вопросы о предметах, отсылки и формы для людей.',
        uk: 'Запитання про предмети, відсилання до них і форми для людей.',
        de: 'Fragen nach Sachen, Rückverweise und die Formen für Personen.',
      },
    ],
  },
  {
    title_de: 'Ein Wort, viele Aufgaben',
    en: 'One word, many jobs',
    ru: 'Одно слово — много значений',
    uk: 'Одне слово — багато значень',
    de: '',
    cards: [
      {
        href: '/referenz/lassen',
        title: 'lassen',
        en: 'Allow, have done, leave, give up, suggest — the forms, the patterns and the two rules.',
        ru: 'Разрешить, поручить, оставить, бросить, предложить — формы, схемы и два правила.',
        uk: 'Дозволити, доручити, залишити, кинути, запропонувати — форми, схеми та два правила.',
        de: 'Erlauben, veranlassen, zurücklassen, aufgeben, vorschlagen — die Formen, die Satzmuster und die zwei Regeln.',
      },
    ],
  },
  {
    title_de: 'Wortverbindungen',
    en: 'Words that go together',
    ru: 'Слова, которые идут вместе',
    uk: 'Слова, що йдуть разом',
    de: '',
    cards: [
      {
        href: '/referenz/rektion',
        title: 'Rektion',
        en: 'Which preposition and case a verb, adjective or noun takes — searchable.',
        ru: 'Какой предлог и падеж нужен глаголу, прилагательному или существительному — с поиском.',
        uk: 'Який прийменник і відмінок потрібен дієслову, прикметнику чи іменнику — з пошуком.',
        de: 'Welche Präposition und welchen Kasus ein Verb, Adjektiv oder Nomen verlangt — mit Suche.',
      },
      {
        href: '/referenz/kollokationen',
        title: 'Kollokationen',
        en: 'The fixed verb a noun takes: einen Termin vereinbaren, eine Prüfung bestehen.',
        ru: 'Глагол, закреплённый за существительным: einen Termin vereinbaren, eine Prüfung bestehen.',
        uk: 'Дієслово, закріплене за іменником: einen Termin vereinbaren, eine Prüfung bestehen.',
        de: 'Das feste Verb zu einem Nomen: einen Termin vereinbaren, eine Prüfung bestehen.',
      },
      {
        href: '/referenz/redemittel',
        title: 'Redemittel',
        en: 'Ready-made phrases for suggesting, disagreeing, complaining and asking.',
        ru: 'Готовые обороты, чтобы предложить, возразить, пожаловаться и попросить.',
        uk: 'Готові звороти, щоб запропонувати, заперечити, поскаржитися й попросити.',
        de: 'Feste Wendungen zum Vorschlagen, Widersprechen, Beschweren und Bitten.',
      },
    ],
  },
  {
    title_de: 'Nachschlagen',
    en: 'Lookup tables',
    ru: 'Справочные таблицы',
    uk: 'Довідкові таблиці',
    de: '',
    cards: [
      {
        href: '/referenz/zahlen-datum-zeit',
        title: 'Zahlen, Datum & Zeit',
        en: 'Numbers, ordinals, the clock and the calendar.',
        ru: 'Числа, порядковые числительные, время и календарь.',
        uk: 'Числа, порядкові числівники, час і календар.',
        de: 'Zahlen, Ordnungszahlen, Uhrzeit und Kalender.',
      },
      {
        href: '/referenz/wortnetze',
        title: 'Wortnetze',
        en: 'Word families, close meanings and learner-safe memory bridges.',
        ru: 'Семьи слов, близкие значения и надёжные опоры для памяти.',
        uk: 'Родини слів, близькі значення та надійні опори для пам’яті.',
        de: 'Wortfamilien, ähnliche Bedeutungen und Merkhilfen.',
      },
    ],
  },
  {
    title_de: 'Schreiben',
    en: 'Written genres',
    ru: 'Письменные жанры',
    uk: 'Письмові жанри',
    de: '',
    cards: [
      {
        href: '/referenz/briefe',
        title: 'Briefe & Nachrichten',
        en: 'Greetings, sign-offs and register — with three complete models.',
        ru: 'Обращения, подписи и регистр — с тремя полными образцами.',
        uk: 'Звертання, підписи та регістр — із трьома повними зразками.',
        de: 'Anrede, Gruß und Stil, mit drei vollständigen Beispielen.',
      },
    ],
  },
];
