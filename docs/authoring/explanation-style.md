# Explanation style — plain language in every half

How an explanation sounds in Russian, Ukrainian, English and German. [`article-prose.md`](article-prose.md)
owns the shape of an article; this file owns the sentences, wherever a learner reads them: article
halves, `explain`, vocabulary notes, goals, checklists.

**The test:** would a good teacher say this sentence, in this language, to an adult across a table?
If a native speaker has to translate it back into grammar terms, rewrite it.

## What an explanation contains

1. **Why the right answer is right**, in terms of the sentence in front of the learner.
2. **Why the likely mistake is wrong**, if there is a likely one.
3. Nothing else. No praise of the rule, no second rule, no preview of a later topic.

Two to four sentences. A rule the learner meets often gets its ordinary grammar name; use the same
name every time, in every topic.

## The course's private metaphors are banned

These grew inside the English drafts and were carried into the other languages, where they are not
idiomatic. A reader who has not learned the metaphor cannot decode it.

| Metaphor | Instead: English | Russian | Ukrainian |
| --- | --- | --- | --- |
| a word **takes, carries, holds, wears** something (*берёт, несёт, держит, носит*) | *is followed by*, *has the ending*, *needs*, *stands in* | «употребляется с», «имеет окончание», «требует», «стоит в» | «вживається з», «має закінчення», «потребує», «стоїть у» |
| **the wall** (*стена, стіна*) for the end of a clause | *at the end of the clause* | «в самом конце», «на последнем месте» | «у самому кінці», «на останньому місці» |
| **bare** (*голый, голий*) | *without an ending*, *without* zu, *without an article* | «без окончания», «без zu», «без артикля» | «без закінчення», «без zu», «без артикля» |
| a **chunk** (*кусок, шматок*) that is **welded** (*приварен*) | *a fixed combination*, *learn them together* | «устойчивое сочетание», «учите вместе» | «стале сполучення», «вчіть разом» |
| the hand **reaches for, writes** (*рука тянется, рука пишет*) | *it is tempting to say* | «хочется сказать», «легко ошибиться и написать» | «хочеться сказати», «легко помилитися й написати» |
| a clause **parks**, a verb **travels, jumps** (*паркует, едет, прыгает*) | *stands*, *goes to the end* | «стоит», «ставится в конец» | «стоїть», «ставиться в кінець» |
| words do **work** or a **job** (*делает работу, много работ*) | *is used for*, *means* | «служит для», «означает» | «служить для», «означає» |

Ordinary dead metaphors stay: a verb *stands* in second position, a preposition *requires* the
dative. *Управлять, требовать, согласовываться* are the normal Russian terms; *керувати, вимагати,
узгоджуватися* the Ukrainian ones. *Взять* is fine when a person takes a thing.

## Habits to break

- **The grader's voice.** «Оценивается …», *Graded is …* tells the learner what the checker reads.
  Say what matters in the sentence: «Главное здесь — порядок слов: …», or start with the rule.
- **«Ровно», *exactly*.** «Ровно» belongs to numbers and time («ровно в пять»). For sameness write
  «так же, как», «то же самое, что»; Ukrainian «так само, як». English *exactly* is rarely needed.
- **File names.** A learner does not know what `verkehr-unterwegs-a2` is. Name the word and, if it
  helps, the level: «как у слова der Motor».
- **Aphorisms.** «Два глагола, два разных адреса» says less than «глаголы стоят в разных местах».
- **Telegraphic notes.** A note is written in sentences. «Мужской род, множественное на -s, s
  глухое» becomes a sentence, or goes when the card already shows it.
- **Dashes and colons in series.** One per sentence. Two thoughts are two sentences.
- **Participle and gerund chains.** One subordinate clause per sentence is enough in Russian too.

## Vocabulary notes

A note is read on the back of one card, alone. It has room for **one thing that helps the learner use
the word**: the pattern it needs, the neighbour it is confused with, a false friend, a register that
would embarrass them. Aim for 30 words in each language; B1 notes over 45 are too long.

- Leave out what the card already shows: gender, plural, stress, the IPA, the example.
- Leave out word history and regular word formation, unless it is the way to remember the word.
- Never point to another entry («выше», *next*, «следующая запись»): the reader sees no list.
- No note is better than an empty one. An entry whose use is plain from its example needs none.

## Claims about the reader's language

A half may compare German with the reader's language only when the comparison is true of that
language, and complete. Three ways it goes wrong:

- **Inherited.** English *if* covers *ob* and *wenn*; Russian separates them («ли» and «если»). An
  explanation of the English problem is false in the Russian half.
- **Too absolute.** «Нельзя» is *darf nicht* when something is forbidden and *kann nicht* when it is
  impossible. *Always* and *never* need a search for the counterexample first.
- **Wrong example.** «Я устал» does not show a missing *sein*: it is a past-tense verb. «Я дома» does.

When in doubt, explain from the German side.

## Forms of address and terms

Russian and Ukrainian address the learner as «вы» / «ви», lower case. German explanations use *du*.
Grammatical terms are the ones of that language's school grammar; the German term may follow in
brackets once: «придаточное предложение (Nebensatz)», afterwards one of the two.

The cases are «именительный, родительный, дательный, винительный падеж» and «називний, родовий,
давальний, знахідний відмінок», or the German term (*mit* + Dativ). Never the transliterations
«датив», «аккузатив», «генитив», «номинатив»: a reader who learned the cases at school does not know
them. The test holds this at zero.

## The ratchet

`tests/explanation-style.test.ts` counts the patterns a search can find, per language, and fails when
a count rises. It finds candidates only: a wall in a flat is a wall. Lower a ceiling in the change
that lowers its count. Never lower it by script-replacing a word.
