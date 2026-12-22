import type { ExamModuleId } from './exam-sim';

/** One module of an exam as its public rules describe it. */
export interface ExamAufbau {
  modul: ExamModuleId;
  /** as printed: some durations are "ca." */
  dauer: string;
  teile: number;
  /** scored tasks, where the module has a fixed number of them */
  aufgaben?: number;
  inhalt: { en: string; ru: string; uk: string; de: string };
}

/** goethe.de's own page with the free practice sets of a level. */
export const officialPracticeUrl = (level: string): string =>
  `https://www.goethe.de/de/spr/prf/ueb/p${level}.html`;

export interface GoetheExam {
  level: 'a1' | 'a2' | 'b1' | 'b2';
  title: string;
  subtitle?: string;
  /** what the exam consists of; the level page shows it where it is given */
  aufbau?: readonly ExamAufbau[];
}

/**
 * The exams Prüfung prepares for, in the order the hub shows them. The Goethe levels are
 * routes (`/pruefung/<level>`) whether or not the official sets are on this device: a level
 * page without them says so (ADR 0009). Leben in Deutschland lives under `/pruefung/leben`.
 */
export const GOETHE_EXAMS: readonly GoetheExam[] = [
  { level: 'a1', title: 'Goethe-Zertifikat A1', subtitle: 'Start Deutsch 1' },
  { level: 'a2', title: 'Goethe-Zertifikat A2' },
  { level: 'b1', title: 'Goethe-/ÖSD-Zertifikat B1' },
  {
    level: 'b2',
    title: 'Goethe-Zertifikat B2',
    // Durations, Teile, items and points: Durchführungsbestimmungen Goethe-Zertifikat B2,
    // Stand 1. September 2023, §1, §3, §4 and §6. Text types: goethe.de's page on the exam.
    aufbau: [
      {
        modul: 'lesen',
        dauer: '65 Minuten',
        teile: 5,
        aufgaben: 30,
        inhalt: {
          en: 'Forum posts, articles from newspapers and magazines, comments, and rules.',
          ru: 'Сообщения на форуме, статьи из газет и журналов, комментарии, правила.',
          uk: 'Дописи на форумі, статті з газет і журналів, коментарі, правила.',
          de: 'Forumsbeiträge, Artikel aus Zeitungen und Zeitschriften, Kommentare und Regeln.',
        },
      },
      {
        modul: 'hoeren',
        dauer: 'ca. 40 Minuten',
        teile: 4,
        aufgaben: 30,
        inhalt: {
          en: 'Conversations, interviews, talks and radio programmes.',
          ru: 'Разговоры, интервью, доклады и радиопередачи.',
          uk: 'Розмови, інтерв’ю, доповіді та радіопередачі.',
          de: 'Gespräche, Interviews, Vorträge und Radiosendungen.',
        },
      },
      {
        modul: 'schreiben',
        dauer: '75 Minuten',
        teile: 2,
        inhalt: {
          en: 'A forum post in which you give and support your opinion on a current topic, and a formal message at work.',
          ru: 'Сообщение на форуме, где вы высказываете и обосновываете своё мнение на актуальную тему, и официальное письмо по работе.',
          uk: 'Допис на форумі, де ви висловлюєте й обґрунтовуєте свою думку на актуальну тему, і офіційний лист по роботі.',
          de: 'Ein Forumsbeitrag, in dem du deine Meinung zu einem aktuellen Thema begründest, und eine formelle Nachricht im Beruf.',
        },
      },
      {
        modul: 'sprechen',
        dauer: 'ca. 15 Minuten zu zweit',
        teile: 2,
        inhalt: {
          en: 'You give a short talk and answer questions about it, then discuss a controversial topic with your partner. You have 15 minutes to prepare.',
          ru: 'Вы делаете короткий доклад и отвечаете на вопросы, а потом обсуждаете с партнёром спорную тему. На подготовку даётся 15 минут.',
          uk: 'Ви робите коротку доповідь і відповідаєте на запитання, а потім обговорюєте з партнером спірну тему. На підготовку дається 15 хвилин.',
          de: 'Du hältst einen kurzen Vortrag und beantwortest Fragen dazu, dann diskutiert ihr zu zweit über ein kontroverses Thema. Zur Vorbereitung hast du 15 Minuten.',
        },
      },
    ],
  },
];
