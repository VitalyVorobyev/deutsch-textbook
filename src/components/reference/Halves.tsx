import { emphasize } from '@da/renderers/emphasis';

/** The explanation halves of a reference text, with the author's `*…*` and `**…**` rendered. */
export default function Halves({
  text,
}: {
  text: { en: string; ru: string; uk: string; de?: string };
}) {
  return (
    <>
      <span className="lang-en">{emphasize(text.en)}</span>
      <span className="lang-ru">{emphasize(text.ru)}</span>
      <span className="lang-uk">{emphasize(text.uk)}</span>
      {text.de && (
        <span className="lang-de" lang="de">
          {emphasize(text.de)}
        </span>
      )}
    </>
  );
}

/** A German example sentence; `**…**` marks the words the rule is about. */
export function GermanSentence({ de }: { de: string }) {
  return <>{emphasize(de)}</>;
}
