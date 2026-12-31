import { useEffect, useState } from "react";
import type { Language } from "@whox-that/core/shared";
import { rememberLanguage } from "../../i18n/light";
import { safeLanguage } from "../safeLanguage";
import { APP_TITLE } from "../title";
import { LanguageMenu } from "../ui/LanguageMenu";
import { TextLink } from "../ui/TextLink";
import { addressOf, type Page, PAGES } from "./address";
import { IS_DRAFT, LAST_CHANGE } from "./draft";
import { FactTable } from "./FactTable";
import { TEXTS } from "./texts";
import type { Block } from "./texts/types";

/** From the build. Null if the owner hasn't written it, and then the page says so. */
const contactEmail = (): string | null => import.meta.env.VITE_CONTACT_EMAIL?.trim() || null;

/** A page with only a text, in the language of the game. */
export function TextPage({ page }: { page: Page }) {
  const [language, setLanguage] = useState(safeLanguage);
  const texts = TEXTS[language];
  const { title, lead, sections } = texts[page];
  const { contact } = texts;
  const email = contactEmail();
  const date = new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(new Date(LAST_CHANGE));

  useEffect(() => {
    document.title = `${title} · ${APP_TITLE}`;
    document.documentElement.lang = language;
  }, [title, language]);

  const changeLanguage = (next: Language) => {
    setLanguage(next);
    rememberLanguage(next);
  };

  return (
    <div className="mx-auto max-w-[840px] wrap-anywhere px-5 pt-3 pb-8 sm:px-8">
      {/* React moves it to the head. */}
      {IS_DRAFT && <meta name="robots" content="noindex" />}
      <header className="flex flex-wrap items-center justify-between gap-x-4 print:hidden">
        <LanguageMenu name={texts.languages} language={language} onLanguage={changeLanguage} />
        <TextLink href={import.meta.env.BASE_URL}>{texts.toGame}</TextLink>
      </header>
      <main className="grid gap-9 pt-4">
        <div className="grid gap-4">
          {IS_DRAFT && <p className="border-l-4 border-orange pl-3 font-semibold">{texts.draft}</p>}
          <h1 className="text-4xl">{title}</h1>
          <p className="text-lg">{lead}</p>
          <p className="text-[15px] text-muted">
            {texts.lastChange} <time dateTime={LAST_CHANGE}>{date}</time>
          </p>
        </div>
        {sections.map((section) => (
          <section key={section.title} className="grid gap-3">
            <h2 className="break-after-avoid text-2xl">{section.title}</h2>
            {section.blocks.map((block, i) => (
              <BlockOf key={i} block={block} name={section.title} />
            ))}
          </section>
        ))}
        <section className="grid gap-3">
          <h2 className="break-after-avoid text-2xl">{contact.title}</h2>
          {email === null ? (
            <p>{contact.nobody}</p>
          ) : (
            <p>
              {contact.write} <TextLink href={`mailto:${email}`}>{email}</TextLink>
            </p>
          )}
        </section>
      </main>
      <footer className="mt-9 flex flex-wrap gap-x-4 border-t border-line pt-3 print:hidden">
        {PAGES.filter((other) => other !== page).map((other) => (
          <TextLink key={other} href={addressOf(other)}>
            {texts[other].title}
          </TextLink>
        ))}
        <TextLink href={import.meta.env.BASE_URL}>{texts.toGame}</TextLink>
      </footer>
    </div>
  );
}

function BlockOf({ block, name }: { block: Block; name: string }) {
  if (typeof block === "string") return <p>{block}</p>;
  if ("columns" in block) return <FactTable name={name} table={block} />;
  return (
    <ul className="grid list-disc gap-1.5 pl-6">
      {block.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  );
}
