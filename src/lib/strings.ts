/**
 * Chrome strings — the UI's own furniture (navigation, buttons, section
 * labels), as opposed to the content's explanation language.
 *
 * Two independent axes (docs/adrs/0005-explanation-languages.md), never conflated: `UiLang` picks
 * the chrome language per profile and defaults to 'de' — today's exact UI —
 * while `ExplainLang` (src/lib/prefs.ts) picks which half of a Bilingual
 * block is shown. Full immersion is simply uiLang 'de' over any explanation
 * language.
 *
 * The classification rule: a string enters this table iff it is German
 * today. Helper text that follows the explanation language stays an
 * ExplainLang surface (a pick() record) and is never reclassified — that is
 * what makes the 'de' default zero-visual-change by construction.
 *
 * Every entry carries all four languages (`satisfies` enforces it), so chrome
 * needs no uk→en fallback — unlike content, where uk is optional.
 */

export type UiLang = 'de' | 'en' | 'ru' | 'uk';
export const UI_LANGS: readonly UiLang[] = ['de', 'en', 'ru', 'uk'];

// The per-profile `da:uilang:<profileId>` key is retired: the chrome language
// is pinned to German (resolveUiLang in src/lib/prefs.ts has the rationale).
// Old keys in learners' localStorage are ignored and never written.

type ChromeString = Record<UiLang, string>;

export const STRINGS = {
  'nav.heute': { de: 'Heute', en: 'Today', ru: 'Сегодня', uk: 'Сьогодні' },
  'nav.themen': { de: 'Themen', en: 'Topics', ru: 'Темы', uk: 'Теми' },
  'nav.entdecken': { de: 'Entdecken', en: 'Discover', ru: 'Открытия', uk: 'Відкриття' },
  'nav.referenz': { de: 'Referenz', en: 'Reference', ru: 'Справочник', uk: 'Довідник' },
  'nav.ueben': { de: 'Üben', en: 'Practice', ru: 'Практика', uk: 'Практика' },
  'nav.fortschritt': { de: 'Fortschritt', en: 'Progress', ru: 'Прогресс', uk: 'Прогрес' },
  'nav.ueber': { de: 'Über', en: 'About', ru: 'О курсе', uk: 'Про курс' },
  // Fallback label for the <768px nav disclosure on pages outside the top-level
  // tabs (/install, /konto); the trigger otherwise shows the active tab.
  'nav.menu': { de: 'Navigation', en: 'Navigation', ru: 'Навигация', uk: 'Навігація' },

  // First stop of the Tab key on every page (Base.astro).
  'nav.skip': {
    de: 'Zum Inhalt springen',
    en: 'Skip to content',
    ru: 'Перейти к содержанию',
    uk: 'Перейти до вмісту',
  },

  // The course search (src/components/search/) and the list of reading texts.
  'search.open': { de: 'Suche', en: 'Search', ru: 'Поиск', uk: 'Пошук' },
  'search.close': {
    de: 'Suche schließen',
    en: 'Close search',
    ru: 'Закрыть поиск',
    uk: 'Закрити пошук',
  },
  'search.placeholder': {
    de: 'Wort, Thema oder Text',
    en: 'Word, topic or text',
    ru: 'Слово, тема или текст',
    uk: 'Слово, тема або текст',
  },
  'search.words': { de: 'Wörter', en: 'Words', ru: 'Слова', uk: 'Слова' },
  'search.count': {
    de: '{n} Treffer',
    en: 'Results: {n}',
    ru: 'Найдено: {n}',
    uk: 'Знайдено: {n}',
  },
  'search.none': {
    de: 'Nichts gefunden',
    en: 'Nothing found',
    ru: 'Ничего не найдено',
    uk: 'Нічого не знайдено',
  },
  'search.loading': { de: 'Suche lädt …', en: 'Loading …', ru: 'Загрузка…', uk: 'Завантаження…' },
  'search.more': {
    de: 'Mehr zeigen (noch {n})',
    en: 'Show more ({n} left)',
    ru: 'Показать ещё (осталось {n})',
    uk: 'Показати ще (залишилося {n})',
  },
  'nav.lesetexte': { de: 'Lesetexte', en: 'Reading texts', ru: 'Тексты', uk: 'Тексти' },
  'nav.theme': {
    de: 'Helles oder dunkles Design',
    en: 'Light or dark design',
    ru: 'Светлая или тёмная тема',
    uk: 'Світла або темна тема',
  },
  'reading.all': {
    de: 'Alle Lesetexte',
    en: 'All reading texts',
    ru: 'Все тексты',
    uk: 'Усі тексти',
  },
  'reading.count': { de: '{n} Texte', en: '{n} texts', ru: 'Текстов: {n}', uk: 'Текстів: {n}' },
  'reading.stories': { de: 'Geschichten', en: 'Stories', ru: 'Рассказы', uk: 'Оповідання' },
  'reading.topicTexts': {
    de: 'Texte zu den Themen',
    en: 'Texts on the topics',
    ru: 'Тексты по темам',
    uk: 'Тексти за темами',
  },

  // Shared action buttons (exercise runners, session flow).
  'action.check': { de: 'Prüfen', en: 'Check', ru: 'Проверить', uk: 'Перевірити' },
  'action.next': { de: 'Weiter →', en: 'Next →', ru: 'Дальше →', uk: 'Далі →' },
  'action.done': { de: 'Fertig', en: 'Done', ru: 'Готово', uk: 'Готово' },
  'action.doneArrow': { de: 'Fertig →', en: 'Done →', ru: 'Готово →', uk: 'Готово →' },
  'action.again': { de: 'Nochmal', en: 'Again', ru: 'Ещё раз', uk: 'Ще раз' },
  'action.skip': { de: 'Überspringen →', en: 'Skip →', ru: 'Пропустить →', uk: 'Пропустити →' },
  'action.play': { de: '▶ Anhören', en: '▶ Listen', ru: '▶ Прослушать', uk: '▶ Прослухати' },
  // U+FE0E asks for the plain sign: without it Chromium draws a coloured emoji beside the plain ▶.
  'action.pause': {
    de: '⏸\uFE0E Pause',
    en: '⏸\uFE0E Pause',
    ru: '⏸\uFE0E Пауза',
    uk: '⏸\uFE0E Пауза',
  },
  'action.resume': { de: '▶ Weiter', en: '▶ Resume', ru: '▶ Продолжить', uk: '▶ Продовжити' },
  'action.playSlow': { de: '🐢 Langsam', en: '🐢 Slow', ru: '🐢 Медленно', uk: '🐢 Повільно' },
  'action.cancel': { de: 'Abbrechen', en: 'Cancel', ru: 'Отмена', uk: 'Скасувати' },

  // Flashcard grade buttons (also the ↵ keyboard hint).
  'grade.again': { de: 'Nochmal', en: 'Again', ru: 'Ещё раз', uk: 'Ще раз' },
  'grade.hard': { de: 'Schwer', en: 'Hard', ru: 'Трудно', uk: 'Важко' },
  'grade.good': { de: 'Gut', en: 'Good', ru: 'Хорошо', uk: 'Добре' },
  'grade.easy': { de: 'Leicht', en: 'Easy', ru: 'Легко', uk: 'Легко' },

  // Verdict chip and feedback furniture.
  'verdict.correct': { de: 'Richtig! ✓', en: 'Correct! ✓', ru: 'Правильно! ✓', uk: 'Правильно! ✓' },
  'verdict.wrong': {
    de: 'Leider falsch ✗',
    en: 'Not quite ✗',
    ru: 'К сожалению, неверно ✗',
    uk: 'На жаль, неправильно ✗',
  },
  'verdict.why': { de: 'Warum?', en: 'Why?', ru: 'Почему?', uk: 'Чому?' },

  // Guided session (SessionFlow / ProbeStep). `{n}` is replaced by the caller.
  'session.stepProbes': {
    de: 'Rückblick',
    en: 'Recall check',
    ru: 'Проверка памяти',
    uk: 'Перевірка пам’яті',
  },
  'session.stepReview': { de: 'Wiederholen', en: 'Review', ru: 'Повторение', uk: 'Повторення' },
  'session.stepPattern': {
    de: 'Formen & Muster',
    en: 'Forms & patterns',
    ru: 'Формы и конструкции',
    uk: 'Форми й конструкції',
  },
  'session.stepTraining': { de: 'Training', en: 'Training', ru: 'Тренировка', uk: 'Тренування' },
  'session.stepLearn': {
    de: 'Weiter lernen',
    en: 'Keep learning',
    ru: 'Учиться дальше',
    uk: 'Вчитися далі',
  },
  'session.doneToday': {
    de: 'Heute schon erledigt',
    en: 'Already done today',
    ru: 'На сегодня уже выполнено',
    uk: 'На сьогодні вже виконано',
  },
  'session.repeat': {
    de: 'Nochmal üben',
    en: 'Practice again',
    ru: 'Позаниматься ещё',
    uk: 'Позайматися ще',
  },
  'session.toHome': {
    de: 'Zur Startseite',
    en: 'To the home page',
    ru: 'На главную',
    uk: 'На головну',
  },
  'session.noCardsDue': {
    de: 'Keine Karten fällig — weiter zum Training …',
    en: 'No cards due — on to training …',
    ru: 'Нет карточек к повторению — переходим к тренировке …',
    uk: 'Немає карток до повторення — переходимо до тренування …',
  },
  'session.noCardsDuePattern': {
    de: 'Keine Karten fällig — weiter zu Formen & Muster …',
    en: 'No cards due — on to forms & patterns …',
    ru: 'Нет карточек к повторению — переходим к формам и конструкциям …',
    uk: 'Немає карток до повторення — переходимо до форм і конструкцій …',
  },
  'session.oneCardDue': {
    de: 'Noch 1 Karte fällig — weiter wiederholen',
    en: '1 more card due — keep reviewing',
    ru: 'Осталась 1 карточка — продолжить повторение',
    uk: 'Залишилася 1 картка — продовжити повторення',
  },
  'session.moreCardsDue': {
    de: 'Noch {n} Karten fällig — weiter wiederholen',
    en: '{n} more cards due — keep reviewing',
    ru: 'Осталось карточек: {n} — продолжить повторение',
    uk: 'Залишилося карток: {n} — продовжити повторення',
  },
  'session.noProbesDue': {
    de: 'Keine Rückfragen fällig — weiter …',
    en: 'No recall checks due — moving on …',
    ru: 'Отложенных проверок нет — дальше …',
    uk: 'Відкладених перевірок немає — далі …',
  },
  'session.probesDone': {
    de: 'Rückblick abgeschlossen',
    en: 'Recall check complete',
    ru: 'Проверка памяти завершена',
    uk: 'Перевірка пам’яті завершена',
  },

  // Mixed training empty states.
  'training.emptyNext': {
    de: 'Noch keine Übungen — weiter zum nächsten Schritt …',
    en: 'No exercises yet — on to the next step …',
    ru: 'Упражнений пока нет — к следующему шагу …',
    uk: 'Вправ поки немає — до наступного кроку …',
  },
  'training.emptyTitle': {
    de: 'Noch nichts zu üben',
    en: 'Nothing to practice yet',
    ru: 'Пока нечего тренировать',
    uk: 'Поки немає чого тренувати',
  },
  // Marks a translation dealt again after it was answered wrong earlier in the same run.
  'training.secondTry': {
    de: 'Zweiter Versuch',
    en: 'Second try',
    ru: 'Вторая попытка',
    uk: 'Друга спроба',
  },
  // The same, when it comes back as a cloze or word order of its sentence (`scaffoldFor`).
  'training.secondTryLighter': {
    de: 'Zweiter Versuch, leichter',
    en: 'Second try, easier',
    ru: 'Вторая попытка, проще',
    uk: 'Друга спроба, простіше',
  },

  // Reading section headers.
  'reading.questions': {
    de: 'Fragen zum Text',
    en: 'Questions about the text',
    ru: 'Вопросы к тексту',
    uk: 'Питання до тексту',
  },
  'reading.gist': {
    de: 'Worum geht es?',
    en: 'What is it about?',
    ru: 'О чём текст?',
    uk: 'Про що текст?',
  },

  // Flashcard session furniture.
  'flashcards.dirFormen': { de: 'Formen', en: 'Forms', ru: 'Формы', uk: 'Форми' },
  'flashcards.dirMuster': { de: 'Muster', en: 'Pattern', ru: 'Конструкция', uk: 'Конструкція' },
  'flashcards.musterGap': { de: 'Lücke', en: 'Gap', ru: 'Пропуск', uk: 'Пропуск' },
  'flashcards.taskDeklination': {
    de: 'Setze die Wortgruppe in der richtigen Form ein.',
    en: 'Put the phrase into the sentence in the right form.',
    ru: 'Вставьте словосочетание в предложение в нужной форме.',
    uk: 'Вставте словосполучення в речення в потрібній формі.',
  },
  'flashcards.taskPraeposition': {
    de: 'Ergänze die Präposition, wenn nötig mit Artikel.',
    en: 'Fill in the preposition, and the article if there is one.',
    ru: 'Вставьте предлог и артикль, если он есть.',
    uk: 'Вставте прийменник і артикль, якщо він є.',
  },
  'flashcards.taskUmformung': {
    de: 'Sag den oberen Text anders: Beende den Satz darunter. Schreib nur, was fehlt.',
    en: 'Say the upper text in a different way: finish the sentence below it. Type only the missing part.',
    ru: 'Скажите верхнюю фразу по-другому: закончите предложение под ней. Впишите только то, чего не хватает.',
    uk: 'Скажіть верхню фразу інакше: закінчіть речення під нею. Впишіть лише те, чого бракує.',
  },
  'flashcards.rightFilling': { de: 'Richtig:', en: 'Correct:', ru: 'Верно:', uk: 'Правильно:' },
  'flashcards.alsoCorrect': {
    de: 'Auch richtig:',
    en: 'Also correct:',
    ru: 'Тоже верно:',
    uk: 'Теж правильно:',
  },
  'flashcards.typePlaceholder': {
    de: 'Auf Deutsch …',
    en: 'In German …',
    ru: 'По-немецки …',
    uk: 'Німецькою …',
  },
  'flashcards.typedCorrect': {
    de: '✓ Richtig!',
    en: '✓ Correct!',
    ru: '✓ Правильно!',
    uk: '✓ Правильно!',
  },
  'flashcards.typedWrong': { de: '✗ Falsch', en: '✗ Wrong', ru: '✗ Неверно', uk: '✗ Неправильно' },
  'flashcards.yourInput': {
    de: 'Deine Eingabe:',
    en: 'Your answer:',
    ru: 'Ваш ответ:',
    uk: 'Ваша відповідь:',
  },
  // Full `{n}` templates, not bare labels: Russian and Ukrainian cannot append an
  // invariant word after a count ("1 новых" is agrammatical), so they flip to the
  // tabular colon form while de/en keep today's exact "3 fällig · 1 neu" shape.
  'flashcards.due': {
    de: '{n} fällig',
    en: '{n} due',
    ru: 'к повторению: {n}',
    uk: 'до повторення: {n}',
  },
  'flashcards.new': { de: '{n} neu', en: '{n} new', ru: 'новых: {n}', uk: 'нових: {n}' },

  // Exercise widgets.
  'exercise.specialChars': {
    de: 'Sonderzeichen',
    en: 'Special characters',
    ru: 'Специальные символы',
    uk: 'Спеціальні символи',
  },
  'exercise.words': { de: 'Wörter', en: 'words', ru: 'слов', uk: 'слів' },
  // A task set's listening questions, read before the recording plays (the exam's own rubric).
  'exercise.readTasksFirst': {
    de: 'Lesen Sie zuerst die Aufgaben.',
    en: 'Read the tasks first.',
    ru: 'Сначала прочитайте задания.',
    uk: 'Спочатку прочитайте завдання.',
  },
  'exercise.toFirstTask': {
    de: 'Zur ersten Aufgabe →',
    en: 'To the first task →',
    ru: 'К первому заданию →',
    uk: 'До першого завдання →',
  },

  // Document stimulus.
  'document.everyday': {
    de: 'Alltagsdokument',
    en: 'Everyday document',
    ru: 'Бытовой документ',
    uk: 'Побутовий документ',
  },
  // One per `genre` of a document; `article` is any running text, a blog or a forum too.
  'document.genre.notice': { de: 'Aushang', en: 'Notice', ru: 'Информация', uk: 'Інформація' },
  'document.genre.timetable': { de: 'Fahrplan', en: 'Timetable', ru: 'Расписание', uk: 'Розклад' },
  'document.genre.form': { de: 'Formular', en: 'Form', ru: 'Бланк', uk: 'Бланк' },
  'document.genre.listing': {
    de: 'Anzeige',
    en: 'Advertisement',
    ru: 'Объявление',
    uk: 'Оголошення',
  },
  'document.genre.letter': {
    de: 'Brief oder E-Mail',
    en: 'Letter or e-mail',
    ru: 'Письмо',
    uk: 'Лист',
  },
  'document.genre.receipt': { de: 'Kassenbon', en: 'Receipt', ru: 'Чек', uk: 'Чек' },
  'document.genre.map': { de: 'Plan', en: 'Map', ru: 'План или карта', uk: 'План або карта' },
  'document.genre.chat': { de: 'Chat', en: 'Chat', ru: 'Чат', uk: 'Чат' },
  'document.genre.article': { de: 'Text', en: 'Text', ru: 'Текст', uk: 'Текст' },

  // Schreib-Assistent panel.
  'assist.reenable': {
    de: 'Assistent ist aus — einschalten',
    en: 'Assistant is off — turn it on',
    ru: 'Ассистент выключен — включить',
    uk: 'Асистент вимкнено — увімкнути',
  },
  'assist.request': {
    de: 'Hinweise vom lokalen Assistenten',
    en: 'Hints from the local assistant',
    ru: 'Подсказки локального ассистента',
    uk: 'Підказки локального асистента',
  },
  'assist.allDone': {
    de: 'Alle Hinweise erledigt.',
    en: 'All hints resolved.',
    ru: 'Все подсказки учтены.',
    uk: 'Усі підказки враховано.',
  },
  'assist.disclaimer': {
    de: 'Hinweise sind Vorschläge — keine Bewertung.',
    en: 'Hints are suggestions — not a grade.',
    ru: 'Подсказки — это предложения, а не оценка.',
    uk: 'Підказки — це пропозиції, а не оцінка.',
  },

  // Shared filters (Themen tabs, vocabulary tables).
  'filter.all': { de: 'Alle', en: 'All', ru: 'Все', uk: 'Усі' },
  'filter.level': { de: 'Niveau', en: 'Level', ru: 'Уровень', uk: 'Рівень' },
  'filter.status': { de: 'Status', en: 'Status', ru: 'Статус', uk: 'Статус' },
  // The lookup filter on the Referenz pages built from the Muster decks.
  'referenz.filter': {
    de: 'Wort oder Bedeutung suchen',
    en: 'Search a word or meaning',
    ru: 'Поиск слова или значения',
    uk: 'Пошук слова або значення',
  },
  'referenz.noMatch': {
    de: 'Kein Eintrag passt.',
    en: 'No entry matches.',
    ru: 'Ничего не найдено.',
    uk: 'Нічого не знайдено.',
  },
  'referenz.irregularOnly': {
    de: 'nur unregelmäßige',
    en: 'irregular only',
    ru: 'только неправильные',
    uk: 'лише неправильні',
  },

  // Curriculum strand names (CurriculumStrand ids, STRAND_KEYS in TopicDetail.tsx).
  'strand.foundations': { de: 'Grundlagen', en: 'Foundations', ru: 'Основы', uk: 'Основи' },
  'strand.grammar': { de: 'Grammatik', en: 'Grammar', ru: 'Грамматика', uk: 'Граматика' },
  'strand.communication': {
    de: 'Kommunikation',
    en: 'Communication',
    ru: 'Коммуникация',
    uk: 'Комунікація',
  },
  'strand.vocabulary': { de: 'Wortschatz', en: 'Vocabulary', ru: 'Лексика', uk: 'Лексика' },

  // Konto page (KontoPanel).
  'progress.datenLocal': {
    de: 'Dieses Gerät',
    en: 'This device',
    ru: 'Это устройство',
    uk: 'Цей пристрій',
  },

  // Konto island (AccountPanel / DeviceTokens / OwnerUsers).
  // Buttons and labels only. The explanations beside them follow the learner's
  // explanation language and live as pick() records in the components — the
  // classification rule at the top of this file.
  'account.title': { de: 'Konto', en: 'Account', ru: 'Аккаунт', uk: 'Обліковий запис' },
  'account.cloudTitle': { de: 'Cloud', en: 'Cloud', ru: 'Облако', uk: 'Хмара' },
  'account.signIn': { de: 'Anmelden', en: 'Sign in', ru: 'Войти', uk: 'Увійти' },
  'account.signOut': { de: 'Abmelden', en: 'Sign out', ru: 'Выйти', uk: 'Вийти' },
  'account.sync': {
    de: 'Jetzt synchronisieren',
    en: 'Sync now',
    ru: 'Синхронизировать',
    uk: 'Синхронізувати',
  },
  'sync.inProgress': {
    de: 'Synchronisiere …',
    en: 'Syncing …',
    ru: 'Синхронизация …',
    uk: 'Синхронізація …',
  },
  'sync.offline': {
    de: 'Offline – lokaler Stand',
    en: 'Offline – showing this device',
    ru: 'Нет связи – данные этого устройства',
    uk: "Немає зв'язку – дані цього пристрою",
  },
  'account.connect': { de: 'Verbinden', en: 'Connect', ru: 'Связать', uk: "Пов'язати" },
  'account.disconnect': { de: 'Trennen', en: 'Disconnect', ru: 'Отвязать', uk: "Від'єднати" },
  'account.devices': { de: 'Geräte', en: 'Devices', ru: 'Устройства', uk: 'Пристрої' },
  'account.newDevice': {
    de: 'Neues Gerät',
    en: 'New device',
    ru: 'Новое устройство',
    uk: 'Новий пристрій',
  },
  'account.revoke': { de: 'Widerrufen', en: 'Revoke', ru: 'Отозвать', uk: 'Відкликати' },
  'account.users': { de: 'Nutzer', en: 'Users', ru: 'Пользователи', uk: 'Користувачі' },
  'account.approve': { de: 'Freigeben', en: 'Approve', ru: 'Одобрить', uk: 'Схвалити' },
  'account.block': { de: 'Sperren', en: 'Block', ru: 'Заблокировать', uk: 'Заблокувати' },
  'account.remove': { de: 'Entfernen', en: 'Remove', ru: 'Удалить', uk: 'Видалити' },
  'account.deleteCloud': {
    de: 'Cloud-Kopie löschen',
    en: 'Delete cloud copy',
    ru: 'Удалить копию в облаке',
    uk: 'Видалити копію в хмарі',
  },
  'account.deleteAccount': {
    de: 'Konto löschen',
    en: 'Delete account',
    ru: 'Удалить аккаунт',
    uk: 'Видалити обліковий запис',
  },
  'account.statusPending': {
    de: 'Wartet auf Freigabe',
    en: 'Waiting for approval',
    ru: 'Ожидает одобрения',
    uk: 'Очікує схвалення',
  },
  'account.statusApproved': { de: 'Aktiv', en: 'Active', ru: 'Активен', uk: 'Активний' },
  'account.statusBlocked': {
    de: 'Gesperrt',
    en: 'Blocked',
    ru: 'Заблокирован',
    uk: 'Заблокований',
  },
  'account.accountId': {
    de: 'Konto-ID',
    en: 'Account ID',
    ru: 'ID аккаунта',
    uk: 'ID облікового запису',
  },
  'account.boundProfile': {
    de: 'Verbundenes Profil',
    en: 'Connected profile',
    ru: 'Связанный профиль',
    uk: "Пов'язаний профіль",
  },
  'account.lastSync': {
    de: 'Zuletzt synchronisiert',
    en: 'Last synced',
    ru: 'Последняя синхронизация',
    uk: 'Остання синхронізація',
  },
  'account.never': { de: 'Nie', en: 'Never', ru: 'Никогда', uk: 'Ніколи' },
  'account.cancel': { de: 'Abbrechen', en: 'Cancel', ru: 'Отмена', uk: 'Скасувати' },
  'account.continue': { de: 'Weiter', en: 'Continue', ru: 'Далее', uk: 'Далі' },
  'account.owner': { de: 'Eigentümer', en: 'Owner', ru: 'Владелец', uk: 'Власник' },

  // Themen island (CurriculumPath / TopicDetail / OverviewTable).
  'topics.goal': { de: 'Ziel', en: 'Goal', ru: 'Цель', uk: 'Мета' },
  'topics.clearGoalAria': {
    de: 'Lernziel löschen',
    en: 'Clear the learning goal',
    ru: 'Сбросить учебную цель',
    uk: 'Скинути навчальну мету',
  },
  // Per-tier next-action labels (TIER_ACTION_KEYS in OverviewTable.tsx).
  'topics.actionStart': { de: 'Starten', en: 'Start', ru: 'Начать', uk: 'Почати' },
  'topics.actionContinue': { de: 'Fortsetzen', en: 'Continue', ru: 'Продолжить', uk: 'Продовжити' },
  'topics.actionPractice': {
    de: 'Weiter üben',
    en: 'Keep practicing',
    ru: 'Продолжить упражнения',
    uk: 'Продовжити вправи',
  },
  'topics.actionReview': { de: 'Wiederholen', en: 'Review', ru: 'Повторить', uk: 'Повторити' },
  // Full `{…}` templates: Russian and Ukrainian flip to the tabular colon form
  // where an invariant word after a count would be agrammatical.
  'topics.masteredOf': {
    de: '{done}/{total} gemeistert',
    en: '{done}/{total} mastered',
    ru: 'освоено: {done}/{total}',
    uk: 'опановано: {done}/{total}',
  },
  'topics.masteredCount': {
    de: '{n} gemeistert',
    en: '{n} mastered',
    ru: 'освоено: {n}',
    uk: 'опановано: {n}',
  },
  // The folded mastered topics of an overview level group: "✓ 7 gemeistert — anzeigen".
  'topics.foldShow': { de: 'anzeigen', en: 'show', ru: 'показать', uk: 'показати' },
  'topics.foldHide': { de: 'ausblenden', en: 'hide', ru: 'скрыть', uk: 'приховати' },
  'topics.current': { de: 'aktuell', en: 'current', ru: 'сейчас', uk: 'зараз' },
  'topics.relPrereqs': {
    de: 'Voraussetzungen',
    en: 'Prerequisites',
    ru: 'Предварительные темы',
    uk: 'Попередні теми',
  },
  'topics.relUnlocks': {
    de: 'Baut darauf auf',
    en: 'Builds on this',
    ru: 'Опирается на эту тему',
    uk: 'Спирається на цю тему',
  },
  'topics.relDeepens': { de: 'Vertieft', en: 'Deepens', ru: 'Углубляет', uk: 'Поглиблює' },
  'topics.relDeepenedBy': {
    de: 'Wird vertieft durch',
    en: 'Deepened by',
    ru: 'Подробнее в темах',
    uk: 'Докладніше в темах',
  },
  'topics.relRelated': {
    de: 'Verwandte Themen',
    en: 'Related topics',
    ru: 'Связанные темы',
    uk: 'Пов’язані теми',
  },
  'topics.none': { de: 'Keine', en: 'None', ru: 'Нет', uk: 'Немає' },
  'topics.openTopic': {
    de: 'Thema öffnen',
    en: 'Open the topic',
    ru: 'Открыть тему',
    uk: 'Відкрити тему',
  },
  'topics.setGoal': {
    de: 'Als Ziel setzen',
    en: 'Set as goal',
    ru: 'Сделать целью',
    uk: 'Зробити метою',
  },
  // Status filter options (OverviewTable) — deliberately their own keys, not a
  // future TierBadge's: filter options read plural in ru/uk, a badge reads singular.
  'topics.statusOpen': { de: 'Offen', en: 'Open', ru: 'Открытые', uk: 'Відкриті' },
  'topics.statusNew': { de: 'Neu', en: 'New', ru: 'Новые', uk: 'Нові' },
  'topics.statusRead': { de: 'Gelesen', en: 'Read', ru: 'Прочитанные', uk: 'Прочитані' },
  'topics.statusPracticed': {
    de: 'Geübt',
    en: 'Practiced',
    ru: 'Отработанные',
    uk: 'Відпрацьовані',
  },
  'topics.statusMastered': { de: 'Gemeistert', en: 'Mastered', ru: 'Освоенные', uk: 'Опановані' },
  'topics.search': { de: 'Thema suchen', en: 'Search topics', ru: 'Поиск темы', uk: 'Пошук теми' },
  'topics.countAll': { de: '{n} Themen', en: '{n} topics', ru: 'тем: {n}', uk: 'тем: {n}' },
  'topics.countFiltered': {
    de: '{shown} von {total} Themen',
    en: '{shown} of {total} topics',
    ru: '{shown} из {total} тем',
    uk: '{shown} з {total} тем',
  },
  'topics.emptyFilter': {
    de: 'Keine Themen mit diesem Filter.',
    en: 'No topics match this filter.',
    ru: 'Нет тем с таким фильтром.',
    uk: 'Немає тем із таким фільтром.',
  },

  // Probe backlog card (Heute).
  'probe.backlogTitle': {
    de: 'Probe-Rückstand',
    en: 'Delayed-check backlog',
    ru: 'Очередь отложенных проверок',
    uk: 'Черга відкладених перевірок',
  },

  // Probe-failure remediation (docs/adrs/0003-the-evidence-model.md).
  // `remediationTitle`/`remediationFailed` are the session-end card only (R1);
  // `remediationExhausted` is the badge on the session-end card's family rows.
  'probe.remediationTitle': {
    de: 'Abstandsproben von heute',
    en: "Today's delayed checks",
    ru: 'Отложенные проверки сегодня',
    uk: 'Відкладені перевірки сьогодні',
  },
  'probe.remediationFailed': {
    de: 'hat den Abstand nicht überstanden — der Stoff dazu:',
    en: 'did not survive the interval — the material for it:',
    ru: 'не прошла проверку через время — материал по теме:',
    uk: 'не пройшла перевірку через час — матеріал за темою:',
  },
  'probe.remediationExhausted': {
    de: 'gemessen, nicht bestanden — braucht eine neue Probefamilie',
    en: 'measured, not passed — needs a new probe family',
    ru: 'измерено, но не пройдено — нужны новые контрольные задания',
    uk: 'виміряно, але не пройдено — потрібні нові контрольні завдання',
  },

  // First-steps onboarding card (Heute).
  'today.howItWorks': {
    de: "So funktioniert's",
    en: 'How it works',
    ru: 'Как это работает',
    uk: 'Як це працює',
  },
  // Onboarding step names — their own keys, not nav.ueben/session.stepReview:
  // the role differs (loop step, imperative in ru/uk) and the translations diverge.
  'today.stepRead': { de: 'Lesen', en: 'Read', ru: 'Читайте', uk: 'Читайте' },
  'today.stepPractice': { de: 'Üben', en: 'Practice', ru: 'Упражняйтесь', uk: 'Вправляйтеся' },
  'today.stepReview': { de: 'Wiederholen', en: 'Review', ru: 'Повторяйте', uk: 'Повторюйте' },

  // Vocabulary mastery tables (VocabMastery.tsx).
  'vocab.loading': {
    de: 'Lernstand wird geladen…',
    en: 'Loading your progress…',
    ru: 'Загрузка прогресса…',
    uk: 'Завантаження прогресу…',
  },
  'vocab.search': {
    de: 'Wort suchen…',
    en: 'Search words…',
    ru: 'Поиск слова…',
    uk: 'Пошук слова…',
  },
  'vocab.allStatuses': {
    de: 'Alle Lernstände',
    en: 'All statuses',
    ru: 'Все статусы',
    uk: 'Усі статуси',
  },
  'vocab.allPos': {
    de: 'Alle Wortarten',
    en: 'All parts of speech',
    ru: 'Все части речи',
    uk: 'Усі частини мови',
  },
  'vocab.dueChip': { de: 'fällig', en: 'due', ru: 'к повторению', uk: 'до повторення' },
  'vocab.dirRecognize': {
    de: 'Erkennen · DE→EN/RU',
    en: 'Recognize · DE→EN/RU',
    ru: 'Узнавание · DE→EN/RU',
    uk: 'Розпізнавання · DE→EN/RU',
  },
  'vocab.dirProduce': {
    de: 'Produzieren · EN/RU→DE',
    en: 'Produce · EN/RU→DE',
    ru: 'Воспроизведение · EN/RU→DE',
    uk: 'Відтворення · EN/RU→DE',
  },
  'vocab.cardStats': {
    de: '{reps} Wiederholungen · Intervall {days} T. · {lapses} Fehler',
    en: '{reps} reviews · interval {days} d · {lapses} lapses',
    ru: 'повторений: {reps} · интервал: {days} дн. · ошибок: {lapses}',
    uk: 'повторень: {reps} · інтервал: {days} дн. · помилок: {lapses}',
  },
  'vocab.notStarted': {
    de: 'Noch nicht begonnen',
    en: 'Not started yet',
    ru: 'Ещё не начато',
    uk: 'Ще не розпочато',
  },
  'vocab.dueDate': {
    de: 'Fällig: {date}',
    en: 'Due: {date}',
    ru: 'Повторить: {date}',
    uk: 'Повторити: {date}',
  },
  'vocab.emptyFilter': {
    de: 'Keine Wörter entsprechen den Filtern.',
    en: 'No words match the filters.',
    ru: 'Нет слов, соответствующих фильтрам.',
    uk: 'Немає слів, що відповідають фільтрам.',
  },
  'vocab.byArea': {
    de: 'Wortschatz nach Bereichen',
    en: 'Vocabulary by area',
    ru: 'Лексика по разделам',
    uk: 'Лексика за розділами',
  },
  'vocab.moreBreakdowns': {
    de: 'Mehr Details: nach Thema und Wortart',
    en: 'More detail: by topic and word type',
    ru: 'Подробнее: по темам и частям речи',
    uk: 'Докладніше: за темами та частинами мови',
  },
  'vocab.deckSummary': {
    de: '{due} Wörter fällig · {strong} sicher',
    en: '{due} words due · {strong} secure',
    ru: 'слов к повторению: {due} · надёжных: {strong}',
    uk: 'слів до повторення: {due} · надійних: {strong}',
  },

  // Mastery gate (TopicProgress.tsx).
  'mastery.missingHeader': {
    de: 'Für „Gemeistert“ fehlt noch:',
    en: 'Still missing for “Mastered”:',
    ru: 'Для «Освоено» ещё не хватает:',
    uk: 'Для «Опановано» ще бракує:',
  },
  'mastery.reqAttempts': {
    de: 'Aufgaben gelöst',
    en: 'items answered',
    ru: 'заданий решено',
    uk: 'завдань розв’язано',
  },
  'mastery.reqAccuracy': { de: 'richtig', en: 'correct', ru: 'верно', uk: 'правильно' },
  'mastery.reqDays': {
    de: 'an 2 Tagen geübt',
    en: 'practised on 2 days',
    ru: 'занятия в 2 разных дня',
    uk: 'заняття у 2 різні дні',
  },
  'mastery.reqCards': {
    de: 'Vokabeln wiederholt',
    en: 'flashcards reviewed',
    ru: 'карточки повторены',
    uk: 'картки повторено',
  },

  // Chrome residue: components that never had a language ternary, and
  // static .astro page furniture.
  // A relation between two words on a card's answer side and on Referenz › Wortnetze: the chip
  // says how far the parts explain the word (relationLabelKey, src/lib/srs.ts).
  'relation.formation': {
    de: 'durchsichtig',
    en: 'clear from its parts',
    ru: 'понятно из частей',
    uk: 'зрозуміло з частин',
  },
  'relation.family': {
    de: 'als Ganzes lernen',
    en: 'learn as a whole',
    ru: 'учить целиком',
    uk: 'учити як одне ціле',
  },
  'relation.mnemonic': {
    de: 'Merkbrücke',
    en: 'memory aid',
    ru: 'подсказка для памяти',
    uk: 'підказка для пам’яті',
  },
  'relation.meaning-contrast': {
    de: 'Bedeutungskontrast',
    en: 'difference in meaning',
    ru: 'разница в значении',
    uk: 'різниця в значенні',
  },
  'relation.contrast': { de: 'Kontrast', en: 'contrast', ru: 'различие', uk: 'відмінність' },
  'relation.collocation': {
    de: 'Kollokation',
    en: 'collocation',
    ru: 'сочетание слов',
    uk: 'сполучення слів',
  },
  'relation.register': { de: 'Register', en: 'register', ru: 'стиль речи', uk: 'стиль мовлення' },

  // Tier badge on a single topic — singular forms; topics.status* above are
  // the OverviewTable filter labels and deliberately plural.
  'tier.untouched': { de: 'Neu', en: 'New', ru: 'Новая', uk: 'Нова' },
  'tier.read': { de: 'Gelesen', en: 'Read', ru: 'Прочитана', uk: 'Прочитана' },
  'tier.practiced': { de: 'Geübt', en: 'Practiced', ru: 'Отработана', uk: 'Відпрацьована' },
  'tier.mastered': { de: 'Gemeistert', en: 'Mastered', ru: 'Освоена', uk: 'Опанована' },
  'tier.manual': { de: 'manuell', en: 'manual', ru: 'вручную', uk: 'вручну' },
  'tier.selfLearned': { de: 'gelernt', en: 'learned', ru: 'изучено', uk: 'вивчено' },
  'tier.selfLearnedTitle': {
    de: 'Selbsteinschätzung – ändert den gemessenen Stand nicht',
    en: 'Self-assessment — does not change the measured state',
    ru: 'Самооценка — не меняет измеренный статус',
    uk: 'Самооцінка — не змінює виміряний стан',
  },
  // Placement (Einstufungstest) — a passed topic is green but is NOT a tier, so these
  // labels must never read like `tier.mastered`. "eingestuft"/"placed" says what happened:
  // the course stopped teaching it, not that the learner was measured as having mastered it.
  'placement.title': {
    de: 'Einstufungstest',
    en: 'Placement test',
    ru: 'Тест на уровень',
    uk: 'Тест на рівень',
  },
  'placement.badge': { de: 'eingestuft', en: 'placed', ru: 'зачтено', uk: 'зараховано' },
  'placement.badgeTitle': {
    de: 'Im Einstufungstest bestanden – ändert den gemessenen Stand nicht',
    en: 'Passed in the placement test — does not change the measured state',
    ru: 'Зачтено по тесту на уровень — не меняет измеренный статус',
    uk: 'Зараховано за тестом на рівень — не змінює виміряний стан',
  },
  'placement.apply': {
    de: 'Ergebnis übernehmen',
    en: 'Apply result',
    ru: 'Применить результат',
    uk: 'Застосувати результат',
  },
  'placement.applied': {
    de: 'Ergebnis übernommen',
    en: 'Result applied',
    ru: 'Результат применён',
    uk: 'Результат застосовано',
  },
  'placement.entry': {
    de: 'Ich kann schon etwas Deutsch',
    en: 'I already know some German',
    ru: 'Я уже немного знаю немецкий',
    uk: 'Я вже трохи знаю німецьку',
  },
  // Shown instead of `placement.entry` once the test has been started but not applied. The
  // answers survive (ExerciseSet saves them through `resume.ts`), so the learner is picking
  // up where they left off — saying "take the test" there would read as starting over.
  'placement.resume': {
    de: 'Einstufungstest fortsetzen',
    en: 'Continue the placement test',
    ru: 'Продолжить тест на уровень',
    uk: 'Продовжити тест на рівень',
  },
  'placement.counter': { de: 'eingestuft', en: 'placed', ru: 'зачтено', uk: 'зараховано' },
  'evidence.read': { de: 'Gelesen', en: 'Read', ru: 'Прочитано', uk: 'Прочитано' },
  'evidence.practiced': { de: 'Geübt', en: 'Practiced', ru: 'Отработано', uk: 'Відпрацьовано' },
  'evidence.spaced': { de: '2 Tage', en: '2 days', ru: '2 дня', uk: '2 дні' },
  'evidence.vocab': { de: 'Vokabeln', en: 'Vocab', ru: 'Слова', uk: 'Слова' },
  // Static pages: Heute, Session, Üben, topic/vocab/discovery furniture, footer.
  // Heute's one optional Entdecken piece (ZumLesen.tsx).
  'today.zumLesen': { de: 'Zum Lesen', en: 'To read', ru: 'Почитать', uk: 'Почитати' },
  'today.startSession': {
    de: 'Session starten →',
    en: 'Start session →',
    ru: 'Начать сессию →',
    uk: 'Почати сесію →',
  },
  'session.pageTitle': {
    de: 'Tägliche Session',
    en: 'Daily session',
    ru: 'Ежедневная сессия',
    uk: 'Щоденна сесія',
  },
  'training.pageTitle': {
    de: 'Gemischtes Training',
    en: 'Mixed training',
    ru: 'Смешанная тренировка',
    uk: 'Змішане тренування',
  },
  'about.pageTitle': {
    de: 'Über Deutsch-Atlas',
    en: 'About Deutsch-Atlas',
    ru: 'О Deutsch-Atlas',
    uk: 'Про Deutsch-Atlas',
  },
  'ueben.tabKarten': { de: 'Karten', en: 'Cards', ru: 'Карточки', uk: 'Картки' },
  'ueben.tabTraining': { de: 'Training', en: 'Training', ru: 'Тренировка', uk: 'Тренування' },
  'ueben.tabPruefung': { de: 'Prüfung', en: 'Exam', ru: 'Экзамен', uk: 'Іспит' },
  // The Karten page's two runs, one card family each (ADR 0029): word cards and pattern cards.
  'karten.words': { de: 'Wörter', en: 'Words', ru: 'Слова', uk: 'Слова' },
  'karten.patterns': {
    de: 'Formen & Muster',
    en: 'Forms & patterns',
    ru: 'Формы и конструкции',
    uk: 'Форми й конструкції',
  },
  'karten.nothingDue': {
    de: 'Heute nichts fällig',
    en: 'Nothing due today',
    ru: 'Сегодня повторять нечего',
    uk: 'Сьогодні повторювати нічого',
  },
  // Heute's two card tiles: the link that starts each run.
  'karten.reviewWords': {
    de: 'Wörter wiederholen',
    en: 'Review words',
    ru: 'Повторить слова',
    uk: 'Повторити слова',
  },
  'karten.reviewPatterns': {
    de: 'Formen & Muster wiederholen',
    en: 'Review forms & patterns',
    ru: 'Повторить формы и конструкции',
    uk: 'Повторити форми й конструкції',
  },
  'karten.decks': { de: 'Alle Decks', en: 'All decks', ru: 'Все колоды', uk: 'Усі колоди' },
  // Colon style in ru/uk: it sidesteps numeral agreement ("5 колод", "2 колоды").
  'karten.deckCount': { de: '{n} Decks', en: '{n} decks', ru: 'колод: {n}', uk: 'колод: {n}' },
  // A sub-tab, not a top-level one: the owner ruled that eight tabs is too many and that exam
  // training is training. Abbreviated so the sub-nav still fits at 375 px.
  'ueben.tabLeben': { de: 'Leben in D.', en: 'Life in G.', ru: 'Жизнь в Г.', uk: 'Життя в Н.' },
  'vocab.allWords': { de: 'Alle Wörter', en: 'All words', ru: 'Все слова', uk: 'Усі слова' },
  // Colon style in ru/uk on purpose: it sidesteps numeral agreement, which a
  // flat template cannot carry ("21 слов" is not Russian).
  'vocab.deckSize': {
    de: '{words} Wörter · {cards} Karten',
    en: '{words} words · {cards} cards',
    ru: 'Слов: {words} · Карточек: {cards}',
    uk: 'Слів: {words} · Карток: {cards}',
  },
  'vocab.groupTopic': { de: 'Thema', en: 'Topic', ru: 'Тема', uk: 'Тема' },
  'vocab.groupPos': { de: 'Wortart', en: 'Part of speech', ru: 'Часть речи', uk: 'Частина мови' },
  'topic.prerequisites': {
    de: 'Voraussetzungen:',
    en: 'Prerequisites:',
    ru: 'Предварительные темы:',
    uk: 'Попередні теми:',
  },
  'topic.draft': { de: 'Entwurf', en: 'Draft', ru: 'Черновик', uk: 'Чернетка' },
  'topic.pretestTitle': {
    de: 'Was weißt du schon?',
    en: 'What do you already know?',
    ru: 'Что вы уже знаете?',
    uk: 'Що ви вже знаєте?',
  },
  'topic.sectionReading': {
    de: 'Lesetext',
    en: 'Reading',
    ru: 'Текст для чтения',
    uk: 'Текст для читання',
  },
  'topic.sectionWordField': {
    de: 'Wortfeld',
    en: 'Word field',
    ru: 'Лексическое поле',
    uk: 'Лексичне поле',
  },
  'topic.sectionVocab': { de: 'Wortschatz', en: 'Vocabulary', ru: 'Лексика', uk: 'Лексика' },
  'topic.sectionOwnMistakes': {
    de: 'Meine Fehler',
    en: 'My mistakes',
    ru: 'Мои ошибки',
    uk: 'Мої помилки',
  },
  'topic.ownMistakesHint': {
    de: 'Aus Ihren Antworten in diesem Thema. Ein Eintrag verschwindet, sobald Sie die Aufgabe richtig lösen.',
    en: 'From your answers in this topic. An entry goes away once you answer the task correctly.',
    ru: 'Из ваших ответов по этой теме. Запись исчезает, как только вы решите задание верно.',
    uk: 'З ваших відповідей у цій темі. Запис зникає, щойно ви розв’яжете завдання правильно.',
  },
  'topic.sectionExercises': { de: 'Übungen', en: 'Exercises', ru: 'Упражнения', uk: 'Вправи' },
  // The steps of a topic's Übungen section (ADR 0019) and the skills of its Aufgaben.
  'topic.stepUeben': { de: 'Üben', en: 'Practice', ru: 'Отработка', uk: 'Відпрацювання' },
  'topic.stepUebenHint': {
    de: 'Die Formen des Themas üben, die Grundübung zuerst.',
    en: 'Practise the forms of this topic, the core practice first.',
    ru: 'Отработайте формы этой темы — сначала основную практику.',
    uk: 'Відпрацюйте форми цієї теми — спершу основну практику.',
  },
  'topic.stepAnwenden': { de: 'Anwenden', en: 'Apply', ru: 'Применение', uk: 'Застосування' },
  'topic.stepAnwendenHint': {
    de: 'Dieselben Punkte in neuen Sätzen.',
    en: 'The same points in new sentences.',
    ru: 'Те же явления в новых предложениях.',
    uk: 'Ті самі явища в нових реченнях.',
  },
  'topic.stepAufgaben': { de: 'Aufgaben', en: 'Tasks', ru: 'Задания', uk: 'Завдання' },
  'topic.stepAufgabenHint': {
    de: 'Situationen aus dem Alltag, nach Fertigkeiten geordnet.',
    en: 'Everyday situations, sorted by skill.',
    ru: 'Ситуации из жизни, отдельно для каждого навыка.',
    uk: 'Ситуації з життя, окремо для кожної навички.',
  },
  'topic.stepWiederholen': {
    de: 'Gezielt wiederholen',
    en: 'Targeted review',
    ru: 'Точечное повторение',
    uk: 'Точкове повторення',
  },
  'topic.stepWiederholenHint': {
    de: 'Nur für eine konkrete Verwechslung; auch im gemischten Training verfügbar.',
    en: 'For a specific confusion only; also available in mixed training.',
    ru: 'Пригодится, если вы путаете именно эти формы; задания встречаются и в смешанной тренировке.',
    uk: 'Стане в пригоді, якщо ви плутаєте саме ці форми; завдання трапляються й у змішаному тренуванні.',
  },
  'topic.stepOptional': { de: 'freiwillig', en: 'optional', ru: 'по желанию', uk: 'за бажанням' },
  'topic.countsForCompletion': {
    de: 'zählt für den Abschluss',
    en: 'counts towards completion',
    ru: 'засчитывается для завершения',
    uk: 'зараховується для завершення',
  },
  'topic.pathRule': {
    de: 'Das Thema gilt als bearbeitet, sobald die Grundübung gemacht ist. Alles Weitere vertieft es.',
    en: 'The topic counts as worked through once the core practice is done. Everything after it deepens it.',
    ru: 'Тема считается пройденной, как только выполнена основная практика. Всё остальное её углубляет.',
    uk: 'Тему вважають опрацьованою, щойно виконано основну практику. Усе інше її поглиблює.',
  },
  'topic.nextSet': { de: 'Weiter:', en: 'Next:', ru: 'Дальше:', uk: 'Далі:' },
  'topic.setDone': { de: 'bearbeitet', en: 'worked through', ru: 'пройдено', uk: 'опрацьовано' },
  'topic.itemCount': {
    de: 'Aufgaben: {n}',
    en: 'Items: {n}',
    ru: 'Заданий: {n}',
    uk: 'Завдань: {n}',
  },
  // The line above a set the path opened on because the sets before it are worked through.
  'topic.continueWith': {
    de: 'weiter mit:',
    en: 'continuing with:',
    ru: 'продолжаем:',
    uk: 'продовжуємо:',
  },
  'topic.skillHoeren': { de: 'Hören', en: 'Listening', ru: 'Аудирование', uk: 'Аудіювання' },
  'topic.skillLesen': { de: 'Lesen', en: 'Reading', ru: 'Чтение', uk: 'Читання' },
  'topic.skillSchreiben': { de: 'Schreiben', en: 'Writing', ru: 'Письмо', uk: 'Письмо' },
  'topic.skillSprechen': { de: 'Sprechen', en: 'Speaking', ru: 'Говорение', uk: 'Говоріння' },
  // Topic-kind badge (grammar/vocab-field/communication/phonetics). Dedicated
  // keys rather than reusing strand.*: kinds and strands are different
  // taxonomies that merely share three German words today.
  'kind.grammar': { de: 'Grammatik', en: 'Grammar', ru: 'Грамматика', uk: 'Граматика' },
  'kind.vocabField': { de: 'Wortschatz', en: 'Vocabulary', ru: 'Лексика', uk: 'Лексика' },
  'kind.communication': {
    de: 'Kommunikation',
    en: 'Communication',
    ru: 'Коммуникация',
    uk: 'Комунікація',
  },
  'kind.phonetics': { de: 'Aussprache', en: 'Pronunciation', ru: 'Произношение', uk: 'Вимова' },
  'discovery.links': { de: 'Links', en: 'Links', ru: 'Ссылки', uk: 'Посилання' },

  // Service-worker update prompt. Never auto-applied: reloading mid-exercise
  // discards the attempt the learner was about to log (src/lib/pwa.ts).
  'update.available': {
    de: 'Neue Version verfügbar',
    en: 'New version available',
    ru: 'Доступна новая версия',
    uk: 'Доступна нова версія',
  },
  'update.apply': { de: 'Neu laden', en: 'Reload', ru: 'Перезагрузить', uk: 'Перезавантажити' },
  'update.dismiss': { de: 'Später', en: 'Later', ru: 'Позже', uk: 'Пізніше' },

  // Persistence alert (PersistenceAlert.tsx): unsaved journaled writes and stalled
  // reads. Loud by contract — a stalled store must never look like an empty one.
  'persist.unsavedOne': {
    de: 'Antwort noch nicht gespeichert — Fenster nicht schließen',
    en: 'answer not saved yet — do not close the window',
    ru: 'ответ ещё не сохранён — не закрывайте окно',
    uk: 'відповідь ще не збережена — не закривайте вікно',
  },
  'persist.unsavedMany': {
    de: 'Antworten noch nicht gespeichert — Fenster nicht schließen',
    en: 'answers not saved yet — do not close the window',
    ru: 'ответов ещё не сохранено — не закрывайте окно',
    uk: 'відповідей ще не збережено — не закривайте вікно',
  },
  'persist.retry': {
    de: 'Jetzt erneut versuchen',
    en: 'Retry now',
    ru: 'Повторить сейчас',
    uk: 'Повторити зараз',
  },
  'persist.overflow': {
    de: 'Einige ältere ungespeicherte Einträge gingen über die Journalgrenze hinaus.',
    en: 'Some older unsaved entries exceeded the journal limit.',
    ru: 'Часть старых несохранённых записей вышла за предел журнала.',
    uk: 'Частина старих незбережених записів вийшла за межу журналу.',
  },

  // The calm tier: past the ordinary round trip but still inside the write path's own retry
  // budget. Not an incident — and quitting here is safe, because the journal is synchronous
  // localStorage and replays at the next launch. Red at 10 s against a 45 s deadline is how a
  // slow-but-fine write spent 35 seconds telling the learner not to close the window (ADR 0006).
  'persist.savingOne': {
    de: 'Antwort wird noch gespeichert …',
    en: 'answer still saving …',
    ru: 'ответ ещё сохраняется …',
    uk: 'відповідь ще зберігається …',
  },
  'persist.savingMany': {
    de: 'Antworten werden noch gespeichert …',
    en: 'answers still saving …',
    ru: 'ответов ещё сохраняется …',
    uk: 'відповідей ще зберігається …',
  },
  // Quarantined: the store is fine, the op itself cannot be applied. Named separately because
  // "retry" is not the remedy and pressing it forever is not a plan.
  'persist.unreplayableOne': {
    de: 'Eine Antwort konnte nicht gespeichert werden.',
    en: 'One answer could not be saved.',
    ru: 'Один ответ не удалось сохранить.',
    uk: 'Одну відповідь не вдалося зберегти.',
  },
  'persist.unreplayableMany': {
    de: 'Einige Antworten konnten nicht gespeichert werden.',
    en: 'Some answers could not be saved.',
    ru: 'Несколько ответов не удалось сохранить.',
    uk: 'Кілька відповідей не вдалося зберегти.',
  },
  'persist.retryFailed': {
    de: 'Erneuter Versuch fehlgeschlagen — der Speicher antwortet nicht.',
    en: 'Retry failed — the store is not answering.',
    ru: 'Повтор не удался — хранилище не отвечает.',
    uk: 'Повтор не вдався — сховище не відповідає.',
  },
  'persist.pendingRestart': {
    de: 'Einträge warten auf Wiederherstellung.',
    en: 'entries await recovery.',
    ru: 'записей ожидают восстановления.',
    uk: 'записів очікують відновлення.',
  },
  'persist.restartRequired': {
    de: 'Bitte die App neu starten. Die vorgemerkten Einträge werden beim nächsten Start erneut gespeichert.',
    en: 'Please restart the app. Journaled entries will be retried on the next launch.',
    ru: 'Перезапустите приложение. Сохранение записей из журнала повторится при следующем запуске.',
    uk: 'Перезапустіть застосунок. Збереження записів із журналу повториться під час наступного запуску.',
  },
  'persist.storageBlocked': {
    de: 'Der Wiederherstellungsspeicher ist voll oder blockiert — bitte die App nicht schließen.',
    en: 'Recovery storage is full or blocked — please keep the app open.',
    ru: 'Хранилище восстановления переполнено или заблокировано — не закрывайте приложение.',
    uk: 'Сховище відновлення переповнене або заблоковане — не закривайте застосунок.',
  },
  // Names the LOCAL store on purpose. The learner who met this banner asked whether
  // Cloudflare was down and whether the app was being too quick to give up; it is
  // neither — nothing here touches the network, and the read has already been retried
  // at 0/2/5 s and waited out a 10 s deadline (ADR 0006) before the banner appears.
  // A message that says only "progress could not be loaded" invites the learner to
  // debug the wrong system.
  'persist.loadError': {
    de: 'Der lokale Speicher auf diesem Gerät antwortet nicht — der Fortschritt konnte nicht geladen werden. Deine Daten sind gespeichert (nichts geht verloren) — bitte erneut versuchen oder die App neu starten.',
    en: 'The local store on this device is not responding — progress could not be loaded. Your data is stored and nothing is lost — please retry or restart the app.',
    ru: 'Локальное хранилище на этом устройстве не отвечает — не удалось загрузить прогресс. Данные сохранены, ничего не потеряно — попробуйте ещё раз или перезапустите приложение.',
    uk: 'Локальне сховище на цьому пристрої не відповідає — не вдалося завантажити прогрес. Дані збережено, нічого не втрачено — спробуйте ще раз або перезапустіть застосунок.',
  },
  'corpus.loadError': {
    de: 'Die Übungsinhalte konnten nicht geladen werden. Dein Fortschritt ist davon nicht betroffen — bitte erneut versuchen, sobald eine Verbindung besteht.',
    en: 'The practice content could not be loaded. Your progress is not affected — please retry once you are online.',
    ru: 'Не удалось загрузить учебные материалы. Ваш прогресс не затронут — попробуйте ещё раз, когда появится подключение.',
    uk: 'Не вдалося завантажити навчальні матеріали. Ваш прогрес не постраждав — спробуйте ще раз, коли з’явиться з’єднання.',
  },
  'corpus.loading': {
    de: 'Übungsinhalte werden geladen …',
    en: 'Loading practice content …',
    ru: 'Загружаем учебные материалы …',
    uk: 'Завантажуємо навчальні матеріали …',
  },
  'persist.loadRetry': {
    de: 'Erneut versuchen',
    en: 'Retry',
    ru: 'Повторить',
    uk: 'Повторити',
  },
  'persist.loadErrorShort': {
    de: 'Fortschritt nicht geladen.',
    en: 'Progress not loaded.',
    ru: 'Прогресс не загружен.',
    uk: 'Прогрес не завантажено.',
  },
  'persist.diagTitle': {
    de: 'Speicher-Diagnose',
    en: 'Storage diagnostics',
    ru: 'Диагностика хранилища',
    uk: 'Діагностика сховища',
  },
  'persist.diagNone': {
    de: 'Keine verzögerten Speicherzugriffe in den letzten 7 Tagen.',
    en: 'No stalled store operations in the last 7 days.',
    ru: 'За последние 7 дней зависших обращений к хранилищу не было.',
    uk: 'За останні 7 днів зависань у зверненнях до сховища не було.',
  },
  'persist.diagCount': {
    de: 'Verzögerte Speicherzugriffe (7 Tage)',
    en: 'Stalled store operations (7 days)',
    ru: 'Зависшие обращения к хранилищу (7 дней)',
    uk: 'Зависання у зверненнях до сховища (7 днів)',
  },
  'persist.diagLast': {
    de: 'Zuletzt',
    en: 'Most recent',
    ru: 'Последнее',
    uk: 'Останнє',
  },
  'persist.diagRecovered': {
    de: 'danach doch geladen',
    en: 'loaded after all',
    ru: 'позже загрузилось',
    uk: 'згодом завантажилося',
  },
  'persist.diagNeverSettled': {
    de: 'nie beantwortet',
    en: 'never answered',
    ru: 'ответа не было',
    uk: 'відповіді не було',
  },
  'persist.diagBackup': {
    de: 'Neueste lokale Sicherung',
    en: 'Newest local backup',
    ru: 'Последняя локальная резервная копия',
    uk: 'Найновіша локальна резервна копія',
  },
  'persist.diagBackupNone': {
    de: 'Noch keine Sicherungsdatei gefunden.',
    en: 'No backup file found yet.',
    ru: 'Файл резервной копии пока не найден.',
    uk: 'Файл резервної копії ще не знайдено.',
  },
  'persist.diagStaleStore': {
    de: 'Zweiter Datenspeicher gefunden. Er entsteht, wenn die Programmdatei ohne das App-Paket gestartet wird, und enthält einen eigenen, getrennten Fortschritt. Diese App liest ihn nicht — sie verändert ihn auch nicht.',
    en: 'A second data store was found. It appears when the binary is launched without its app bundle, and holds its own separate progress. This app does not read it — and does not change it either.',
    ru: 'Обнаружено второе хранилище данных. Оно появляется при запуске исполняемого файла без пакета приложения и содержит собственный отдельный прогресс. Это приложение его не читает — и не изменяет.',
    uk: 'Виявлено друге сховище даних. Воно з’являється, коли виконуваний файл запускають без пакета застосунку, і містить власний окремий прогрес. Цей застосунок його не читає — і не змінює.',
  },

  // Leben in Deutschland trainer (/pruefung/leben, ADR 0009). `{…}` placeholders are filled by the caller
  // (`lidText`, src/components/lid/shared.ts). The two pass marks are different tests with
  // different purposes, so every string that names one names which.
  'lid.title': {
    de: 'Leben in Deutschland',
    en: 'Life in Germany',
    ru: 'Жизнь в Германии',
    uk: 'Життя в Німеччині',
  },
  'lid.practice': { de: 'Üben', en: 'Practise', ru: 'Тренировка', uk: 'Тренування' },
  'lid.queueCounts': {
    de: '{due} fällig · {fresh} neu heute',
    en: '{due} due · {fresh} new today',
    ru: 'К повторению: {due} · новых сегодня: {fresh}',
    uk: 'До повторення: {due} · нових сьогодні: {fresh}',
  },
  'lid.mistakes': {
    de: 'Fehler wiederholen',
    en: 'Review mistakes',
    ru: 'Повторить ошибки',
    uk: 'Повторити помилки',
  },
  'lid.mistakesOpen': { de: '{n} offen', en: '{n} open', ru: 'Открыто: {n}', uk: 'Відкрито: {n}' },
  'lid.mistakesQueue': {
    de: '{n} Fehler zu wiederholen',
    en: '{n} mistakes to review',
    ru: 'Ошибок к повторению: {n}',
    uk: 'Помилок до повторення: {n}',
  },
  'lid.mock': {
    de: 'Prüfungssimulation',
    en: 'Mock exam',
    ru: 'Пробный экзамен',
    uk: 'Пробний іспит',
  },
  'lid.mockFacts': {
    de: '{questions} Fragen ({general} + {local} {state}) · {minutes} Minuten',
    en: '{questions} questions ({general} + {local} {state}) · {minutes} minutes',
    ru: 'Вопросов: {questions} ({general} + {local} {state}) · минут: {minutes}',
    uk: 'Питань: {questions} ({general} + {local} {state}) · хвилин: {minutes}',
  },
  'lid.catalogue': {
    de: 'Fragenkatalog',
    en: 'Question catalogue',
    ru: 'Каталог вопросов',
    uk: 'Каталог питань',
  },
  'lid.catalogueHint': {
    de: 'Alle {n} Fragen mit Lösung',
    en: 'All {n} questions with answers',
    ru: 'Все вопросы ({n}) с ответами',
    uk: 'Усі питання ({n}) з відповідями',
  },
  'lid.statSeen': { de: 'gesehen', en: 'seen', ru: 'встречено', uk: 'траплялося' },
  'lid.statSecure': { de: 'sicher', en: 'secure', ru: 'уверенно', uk: 'впевнено' },
  'lid.statShaky': { de: 'unsicher', en: 'shaky', ru: 'неуверенно', uk: 'невпевнено' },
  'lid.statMissed': { de: 'Fehler', en: 'mistakes', ru: 'ошибки', uk: 'помилки' },
  'lid.statDue': { de: 'fällig', en: 'due', ru: 'к повторению', uk: 'до повторення' },
  'lid.modulesTitle': {
    de: 'Themenbereiche',
    en: 'Subject areas',
    ru: 'Тематические блоки',
    uk: 'Тематичні блоки',
  },
  'lid.moduleQuestions': {
    de: '{n} Fragen',
    en: '{n} questions',
    ru: 'Вопросов: {n}',
    uk: 'Питань: {n}',
  },
  'lid.moduleSeen': {
    de: '{seen}/{total} gesehen',
    en: '{seen}/{total} seen',
    ru: 'встречено {seen}/{total}',
    uk: 'траплялося {seen}/{total}',
  },
  'lid.moduleSecure': {
    de: 'davon {secure} sicher ({pct} %)',
    en: '{secure} of them secure ({pct}%)',
    ru: 'из них уверенно: {secure} ({pct} %)',
    uk: 'з них впевнено: {secure} ({pct} %)',
  },
  'lid.legendSecure': {
    de: 'sicher — an zwei Tagen nacheinander richtig',
    en: 'secure — right on two days running',
    ru: 'уверенно — верно два дня подряд',
    uk: 'впевнено — правильно два дні поспіль',
  },
  'lid.legendShaky': {
    de: 'unsicher — zuletzt richtig, aber noch nicht zweimal',
    en: 'shaky — right last day, not yet twice',
    ru: 'неуверенно — в последний день верно, но ещё не дважды',
    uk: 'невпевнено — останнього дня правильно, але ще не двічі',
  },
  'lid.legendMissed': {
    de: 'Fehler — am letzten Tag falsch',
    en: 'mistake — wrong on the last day',
    ru: 'ошибка — в последний день неверно',
    uk: 'помилка — останнього дня неправильно',
  },
  'lid.statusRule': {
    de: 'Jeder Tag zählt einmal: Ein Tag ist nur richtig, wenn jede Antwort an diesem Tag richtig war. Eine Wiederholung nach einem Fehler zählt also erst an einem anderen Tag.',
    en: 'Each day counts once: a day is right only if every answer that day was right. So a retry after a mistake only counts on another day.',
    ru: 'Каждый день считается один раз: день засчитывается, только если все ответы в этот день были верны. Повтор после ошибки засчитывается лишь в другой день.',
    uk: 'Кожен день рахується один раз: день зараховується, лише якщо всі відповіді того дня були правильні. Повтор після помилки зараховується лише іншого дня.',
  },
  'lid.legendUnseen': {
    de: 'noch nicht gesehen',
    en: 'not seen yet',
    ru: 'ещё не встречалось',
    uk: 'ще не траплялося',
  },
  'lid.mocksTitle': {
    de: 'Letzte Prüfungssimulationen',
    en: 'Recent mock exams',
    ru: 'Последние пробные экзамены',
    uk: 'Останні пробні іспити',
  },
  'lid.mocksNone': {
    de: 'Noch keine Simulation. Sie zeigt, wo du gegen beide Bestehensgrenzen stehst.',
    en: 'No mock exam yet. It shows where you stand against both pass marks.',
    ru: 'Пробных экзаменов ещё не было. Они показывают, где вы находитесь относительно обоих проходных баллов.',
    uk: 'Пробних іспитів ще не було. Вони показують, де ви перебуваєте відносно обох прохідних балів.',
  },
  'lid.newPerDay': {
    de: 'Neue Fragen pro Tag',
    en: 'New questions per day',
    ru: 'Новых вопросов в день',
    uk: 'Нових питань на день',
  },
  'lid.emptyTitle': {
    de: 'Noch keine Frage beantwortet',
    en: 'No question answered yet',
    ru: 'Ещё ни одного ответа',
    uk: 'Ще жодної відповіді',
  },
  'lid.emptyBody': {
    de: 'Beginne mit „Üben“: Jeden Tag kommen {n} neue Fragen dazu, Thema für Thema. Fällige Wiederholungen kommen immer zuerst.',
    en: 'Start with “Üben”: {n} new questions a day, topic by topic. Due reviews always come first.',
    ru: 'Начните с «Üben»: каждый день добавляются новые вопросы ({n}), тема за темой. Вопросы к повторению всегда идут первыми.',
    uk: 'Почніть з «Üben»: щодня додаються нові питання ({n}), тема за темою. Питання до повторення завжди йдуть першими.',
  },
  'lid.progress': { de: '{k} von {n}', en: '{k} of {n}', ru: '{k} из {n}', uk: '{k} з {n}' },
  'lid.questionNumber': {
    de: 'Frage {n}',
    en: 'Question {n}',
    ru: 'Вопрос {n}',
    uk: 'Питання {n}',
  },
  // The exam shows its own position ("Frage 4 / 33"); the catalogue's number must not read as a second one.
  'lid.catalogueRef': {
    de: 'Katalog: {label}',
    en: 'Catalogue: {label}',
    ru: 'Каталог: {label}',
    uk: 'Каталог: {label}',
  },
  'lid.explanation': { de: 'Erklärung', en: 'Explanation', ru: 'Объяснение', uk: 'Пояснення' },
  'lid.noExplanation': {
    de: 'Noch keine Erklärung',
    en: 'No explanation yet',
    ru: 'Объяснения пока нет',
    uk: 'Пояснення поки немає',
  },
  'lid.draft': { de: 'Entwurf', en: 'Draft', ru: 'Черновик', uk: 'Чернетка' },
  'lid.source': { de: 'Quelle', en: 'Source', ru: 'Источник', uk: 'Джерело' },
  'lid.translation': {
    de: 'Übersetzung (inoffiziell)',
    en: 'Translation (unofficial)',
    ru: 'Перевод (неофициальный)',
    uk: 'Переклад (неофіційний)',
  },
  'lid.terms': { de: 'Begriffe', en: 'Terms', ru: 'Термины', uk: 'Терміни' },
  'lid.imageLabel': {
    de: 'Bild {n}',
    en: 'Image {n}',
    ru: 'Изображение {n}',
    uk: 'Зображення {n}',
  },
  'lid.imageAlt': {
    de: 'Abbildung zu {question}',
    en: 'Illustration for {question}',
    ru: 'Иллюстрация к {question}',
    uk: 'Ілюстрація до {question}',
  },
  'lid.imageWithheld': {
    de: 'Foto im offiziellen Fragenkatalog (S. {page}) — {credit}',
    en: 'Photo in the official catalogue (p. {page}) — {credit}',
    ru: 'Фото в официальном каталоге (с. {page}) — {credit}',
    uk: 'Фото в офіційному каталозі (с. {page}) — {credit}',
  },
  'lid.imageOpenPdf': {
    de: 'Seite im BAMF-Katalog öffnen ↗',
    en: 'Open the page in the BAMF catalogue ↗',
    ru: 'Открыть страницу в каталоге BAMF ↗',
    uk: 'Відкрити сторінку в каталозі BAMF ↗',
  },
  // The credit of a lesson figure taken from the catalogue (ADR 0009: an official work, §5 UrhG).
  'lid.figureOfficial': {
    de: 'Amtliches Werk (§ 5 UrhG): BAMF, Gesamtfragenkatalog',
    en: 'Official work (§ 5 UrhG): BAMF, full question catalogue',
    ru: 'Официальный документ (§ 5 UrhG): BAMF, полный каталог вопросов',
    uk: 'Офіційний документ (§ 5 UrhG): BAMF, повний каталог питань',
  },
  'lid.doneTitle': {
    de: 'Fertig für jetzt',
    en: 'Done for now',
    ru: 'На сейчас всё',
    uk: 'Наразі все',
  },
  'lid.doneCounts': {
    de: '{n} Antworten · {right} richtig · {wrong} falsch',
    en: '{n} answers · {right} right · {wrong} wrong',
    ru: 'Ответов: {n} · верно: {right} · неверно: {wrong}',
    uk: 'Відповідей: {n} · правильно: {right} · неправильно: {wrong}',
  },
  'lid.nothingDue': {
    de: 'Gerade ist nichts fällig, und die neuen Fragen für heute sind schon dran gewesen.',
    en: 'Nothing is due right now, and today’s new questions have already been asked.',
    ru: 'Сейчас повторять нечего, а новые вопросы на сегодня уже пройдены.',
    uk: 'Зараз повторювати нічого, а нові питання на сьогодні вже пройдено.',
  },
  'lid.noMistakes': {
    de: 'Keine offenen Fehler.',
    en: 'No open mistakes.',
    ru: 'Открытых ошибок нет.',
    uk: 'Відкритих помилок немає.',
  },
  'lid.toOverview': { de: 'Zur Übersicht', en: 'To the overview', ru: 'К обзору', uk: 'До огляду' },
  'lid.simulationNote': {
    de: 'Simulation — kein offizieller Fragebogen',
    en: 'Simulation — not an official question sheet',
    ru: 'Симуляция — не официальный экзаменационный лист',
    uk: 'Симуляція — не офіційний екзаменаційний аркуш',
  },
  'lid.mockRules': {
    de: 'Wie in der Prüfung: keine Übersetzungen, kein Vorlesen, keine Hinweise. Die Antworten stehen in der Reihenfolge des Katalogs.',
    en: 'As in the exam: no translations, no read-aloud, no hints. The answers keep the catalogue’s order.',
    ru: 'Как на экзамене: без переводов, озвучки и подсказок. Ответы идут в порядке каталога.',
    uk: 'Як на іспиті: без перекладів, озвучення й підказок. Відповіді йдуть у порядку каталогу.',
  },
  'lid.passEinbuergerung': {
    de: 'Einbürgerungstest: bestanden ab {n} richtigen Antworten',
    en: 'Citizenship test: passed from {n} correct answers',
    ru: 'Тест на гражданство: сдан от {n} верных ответов',
    uk: 'Тест на громадянство: складено від {n} правильних відповідей',
  },
  'lid.passOrientierungskurs': {
    de: 'Test „Leben in Deutschland“ (Orientierungskurs): bestanden ab {n} richtigen Antworten',
    en: '“Life in Germany” test (orientation course): passed from {n} correct answers',
    ru: 'Тест «Жизнь в Германии» (ориентационный курс): сдан от {n} верных ответов',
    uk: 'Тест «Життя в Німеччині» (орієнтаційний курс): складено від {n} правильних відповідей',
  },
  'lid.mockStart': {
    de: 'Simulation starten',
    en: 'Start the mock exam',
    ru: 'Начать пробный экзамен',
    uk: 'Почати пробний іспит',
  },
  'lid.mockQuestionOf': {
    de: 'Frage {k} / {n}',
    en: 'Question {k} / {n}',
    ru: 'Вопрос {k} / {n}',
    uk: 'Питання {k} / {n}',
  },
  'lid.answeredOf': {
    de: 'beantwortet: {k}/{n}',
    en: 'answered: {k}/{n}',
    ru: 'отвечено: {k}/{n}',
    uk: 'відповідено: {k}/{n}',
  },
  'lid.prev': { de: '← Zurück', en: '← Back', ru: '← Назад', uk: '← Назад' },
  'lid.grid': { de: 'Alle Fragen', en: 'All questions', ru: 'Все вопросы', uk: 'Усі питання' },
  'lid.gridCell': {
    de: 'Frage {n}, {status}',
    en: 'Question {n}, {status}',
    ru: 'Вопрос {n}, {status}',
    uk: 'Питання {n}, {status}',
  },
  'lid.cellAnswered': { de: 'beantwortet', en: 'answered', ru: 'есть ответ', uk: 'є відповідь' },
  'lid.cellOpen': { de: 'offen', en: 'open', ru: 'без ответа', uk: 'без відповіді' },
  'lid.submit': { de: 'Abgeben', en: 'Submit', ru: 'Сдать', uk: 'Здати' },
  'lid.confirmOne': {
    de: '1 Frage ohne Antwort — trotzdem abgeben?',
    en: '1 question unanswered — submit anyway?',
    ru: '1 вопрос без ответа — всё равно сдать?',
    uk: '1 питання без відповіді — все одно здати?',
  },
  'lid.confirmMany': {
    de: '{n} Fragen ohne Antwort — trotzdem abgeben?',
    en: '{n} questions unanswered — submit anyway?',
    ru: 'Вопросов без ответа: {n} — всё равно сдать?',
    uk: 'Питань без відповіді: {n} — все одно здати?',
  },
  'lid.confirmYes': { de: 'Ja, abgeben', en: 'Yes, submit', ru: 'Да, сдать', uk: 'Так, здати' },
  'lid.confirmNo': {
    de: 'Weiter bearbeiten',
    en: 'Keep working',
    ru: 'Продолжить',
    uk: 'Продовжити',
  },
  'lid.timeLeft': {
    de: 'Verbleibende Zeit',
    en: 'Time left',
    ru: 'Осталось времени',
    uk: 'Залишилося часу',
  },
  'lid.resultScore': {
    de: '{n} von {total} richtig',
    en: '{n} of {total} correct',
    ru: 'Верно: {n} из {total}',
    uk: 'Правильно: {n} з {total}',
  },
  'lid.passed': { de: 'bestanden', en: 'passed', ru: 'сдан', uk: 'складено' },
  'lid.failed': { de: 'nicht bestanden', en: 'not passed', ru: 'не сдан', uk: 'не складено' },
  'lid.einbuergerung': {
    de: 'Einbürgerungstest',
    en: 'Citizenship test',
    ru: 'Тест на гражданство',
    uk: 'Тест на громадянство',
  },
  'lid.einbuergerungContext': {
    de: 'ab {n} richtigen Antworten — der Nachweis für die Einbürgerung',
    en: 'from {n} correct answers — the proof required for naturalisation',
    ru: 'от {n} верных ответов — подтверждение для натурализации',
    uk: 'від {n} правильних відповідей — підтвердження для натуралізації',
  },
  'lid.orientierungskurs': {
    de: 'Test „Leben in Deutschland“',
    en: '“Life in Germany” test',
    ru: 'Тест «Жизнь в Германии»',
    uk: 'Тест «Життя в Німеччині»',
  },
  'lid.orientierungskursContext': {
    de: 'ab {n} richtigen Antworten — der Abschluss des Orientierungskurses',
    en: 'from {n} correct answers — the end-of-course test of the orientation course',
    ru: 'от {n} верных ответов — итоговый тест ориентационного курса',
    uk: 'від {n} правильних відповідей — підсумковий тест орієнтаційного курсу',
  },
  'lid.timeUsed': {
    de: 'Zeit: {min} Min.',
    en: 'Time: {min} min',
    ru: 'Время: {min} мин',
    uk: 'Час: {min} хв',
  },
  'lid.timedOut': {
    de: 'Zeit abgelaufen',
    en: 'Time ran out',
    ru: 'Время вышло',
    uk: 'Час вийшов',
  },
  'lid.bankVersion': {
    de: 'Fragenstand {v}',
    en: 'Question bank {v}',
    ru: 'Версия базы вопросов {v}',
    uk: 'Версія бази питань {v}',
  },
  'lid.reviewTitle': {
    de: 'Falsch oder ohne Antwort ({n})',
    en: 'Wrong or unanswered ({n})',
    ru: 'Неверно или без ответа ({n})',
    uk: 'Неправильно або без відповіді ({n})',
  },
  'lid.allCorrect': {
    de: 'Alle Fragen richtig.',
    en: 'Every question correct.',
    ru: 'Все ответы верны.',
    uk: 'Усі відповіді правильні.',
  },
  'lid.yourAnswer': {
    de: 'Deine Antwort',
    en: 'Your answer',
    ru: 'Ваш ответ',
    uk: 'Ваша відповідь',
  },
  'lid.noAnswer': { de: 'ohne Antwort', en: 'unanswered', ru: 'без ответа', uk: 'без відповіді' },
  'lid.correctAnswer': {
    de: 'richtige Antwort',
    en: 'correct answer',
    ru: 'правильный ответ',
    uk: 'правильна відповідь',
  },
  'lid.newMock': {
    de: 'Neue Simulation',
    en: 'New mock exam',
    ru: 'Новый пробный экзамен',
    uk: 'Новий пробний іспит',
  },
  'lid.contents': { de: 'Inhalt', en: 'Contents', ru: 'Содержание', uk: 'Зміст' },
  'lid.aboutTest': { de: 'Der Test', en: 'The test', ru: 'Об экзамене', uk: 'Про іспит' },
  'lid.pdfLink': {
    de: 'Gesamtfragenkatalog (PDF, BAMF)',
    en: 'Full question catalogue (PDF, BAMF)',
    ru: 'Полный каталог вопросов (PDF, BAMF)',
    uk: 'Повний каталог питань (PDF, BAMF)',
  },
  // Lessons (/pruefung/leben/lernen): reading material over the topics; the questions remain the exam.
  'lid.learn': { de: 'Lernen', en: 'Learn', ru: 'Изучение', uk: 'Вивчення' },
  'lid.learnHint': {
    de: '{n} Lektionen zum Hintergrund der Fragen',
    en: '{n} lessons on the background of the questions',
    ru: 'Уроков о том, что стоит за вопросами: {n}',
    uk: 'Уроків про те, що стоїть за питаннями: {n}',
  },
  'lid.lessonsNone': {
    de: 'Noch keine Lektionen.',
    en: 'No lessons yet.',
    ru: 'Уроков пока нет.',
    uk: 'Уроків поки немає.',
  },
  'lid.lessonQuestions': {
    de: '{n} Prüfungsfragen',
    en: '{n} exam questions',
    ru: 'Экзаменационных вопросов: {n}',
    uk: 'Екзаменаційних питань: {n}',
  },
  'lid.lessonTerms': {
    de: 'Wichtige Begriffe',
    en: 'Key terms',
    ru: 'Важные термины',
    uk: 'Важливі терміни',
  },
  'fold.translation': { de: 'Übersetzung', en: 'Translation', ru: 'Перевод', uk: 'Переклад' },
  'fold.erklaerung': {
    de: 'Ausführliche Erklärung',
    en: 'Full explanation',
    ru: 'Подробное объяснение',
    uk: 'Докладне пояснення',
  },
  'lid.lessonQuestionsTitle': {
    de: 'Fragen zu diesem Thema',
    en: 'Questions on this topic',
    ru: 'Вопросы по этой теме',
    uk: 'Питання з цієї теми',
  },
  'lid.lessonPractice': {
    de: 'Diese {n} Fragen üben',
    en: 'Practise these {n} questions',
    ru: 'Тренировать эти вопросы ({n})',
    uk: 'Тренувати ці питання ({n})',
  },
  'lid.lessonSources': { de: 'Quellen', en: 'Sources', ru: 'Источники', uk: 'Джерела' },
  'lid.scopeLesson': {
    de: 'Lektion „{title}“',
    en: 'Lesson “{title}”',
    ru: 'Урок «{title}»',
    uk: 'Урок «{title}»',
  },
  'lid.scopeQueue': {
    de: '{n} Fragen dieser Lektion',
    en: '{n} questions of this lesson',
    ru: 'Вопросов этого урока: {n}',
    uk: 'Питань цього уроку: {n}',
  },
  'lid.backToLesson': {
    de: '← Zur Lektion',
    en: '← Back to the lesson',
    ru: '← К уроку',
    uk: '← До уроку',
  },
  'lid.scopeUnknown': {
    de: 'Diese Lektion gibt es nicht – hier übst du alle Fragen.',
    en: 'There is no such lesson — you are practising all questions here.',
    ru: 'Такого урока нет — здесь тренируются все вопросы.',
    uk: 'Такого уроку немає — тут тренуються всі питання.',
  },
  'lid.moreInLesson': {
    de: 'Mehr dazu: Lektion „{title}“ →',
    en: 'More on this: lesson “{title}” →',
    ru: 'Подробнее: урок «{title}» →',
    uk: 'Докладніше: урок «{title}» →',
  },

  // Reporting a mistake (exercise feedback, flashcard back, site footer).
  'report.open': {
    de: 'Fehler melden',
    en: 'Report a mistake',
    ru: 'Сообщить об ошибке',
    uk: 'Повідомити про помилку',
  },
  'report.send': { de: 'Senden', en: 'Send', ru: 'Отправить', uk: 'Надіслати' },
  'report.mistake': { de: 'Fehler', en: 'Mistake', ru: 'Ошибка', uk: 'Помилка' },
  'report.remark': { de: 'Anmerkung', en: 'Remark', ru: 'Замечание', uk: 'Зауваження' },
  'report.selection': { de: 'Anmerken', en: 'Comment', ru: 'Отметить', uk: 'Позначити' },
  'report.selectionTitle': {
    de: 'Zum markierten Text',
    en: 'On the selected text',
    ru: 'О выделенном тексте',
    uk: 'Про виділений текст',
  },

  'footer.tagline': {
    de: 'Deutsch-Atlas von Vitaly Vorobyev · KI-unterstützt, menschlich gestaltet und redigiert',
    en: 'Deutsch-Atlas by Vitaly Vorobyev · AI-assisted, human-directed and edited',
    ru: 'Deutsch-Atlas Виталия Воробьёва · создано и отредактировано человеком при поддержке ИИ',
    uk: 'Deutsch-Atlas Віталія Воробйова · створено й відредаговано людиною за підтримки ШІ',
  },
} as const satisfies Record<string, ChromeString>;

export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey, uiLang: UiLang): string {
  return STRINGS[key][uiLang];
}

export function isUiLang(v: unknown): v is UiLang {
  return v === 'de' || v === 'en' || v === 'ru' || v === 'uk';
}
