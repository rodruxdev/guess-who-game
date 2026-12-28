import type { Language } from "../shared";
import type { Concept } from "./vocabulary";

interface Phrases {
  readonly cantAnswer: string;
  readonly unclear: string;
  readonly noMoreDetail: string;
  readonly neither: string;
  readonly allTrue: string;
  readonly notAllTrue: string;
  readonly none: string;
  readonly and: string;
  readonly yesOrNo: readonly [string, string];
}

export const PHRASES: Readonly<Record<Language, Phrases>> = {
  es: {
    cantAnswer: "Eso no lo puedo responder, prueba con otra pregunta.",
    unclear: "No entiendo bien la pregunta. ¿Puedes ser más específico?",
    noMoreDetail: "No tengo más detalles sobre eso.",
    neither: "No, ninguna de esas opciones.",
    allTrue: "Sí, todo eso encaja.",
    notAllTrue: "No, no encaja todo.",
    none: "Nada especial, que yo sepa.",
    and: "y",
    yesOrNo: ["No me quedó claro. ¿Es un sí o un no?", "¿Me lo dices con un sí, un no o un «no sé»?"],
  },
  pt: {
    cantAnswer: "Isso eu não sei responder, tente outra pergunta.",
    unclear: "Não entendi bem a pergunta. Pode ser mais específico?",
    noMoreDetail: "Não tenho mais detalhes sobre isso.",
    neither: "Não, nenhuma dessas opções.",
    allTrue: "Sim, tudo isso combina.",
    notAllTrue: "Não, nem tudo combina.",
    none: "Nada especial, que eu saiba.",
    and: "e",
    yesOrNo: ["Não ficou claro. É um sim ou um não?", "Pode responder com sim, não ou «não sei»?"],
  },
  en: {
    cantAnswer: "I can't answer that, try another question.",
    unclear: "I don't quite get the question. Can you be more specific?",
    noMoreDetail: "I have no more details about that.",
    neither: "No, none of those.",
    allTrue: "Yes, all of that fits.",
    notAllTrue: "No, not all of that fits.",
    none: "Nothing special that I know of.",
    and: "and",
    yesOrNo: ["That wasn't clear to me. Is it a yes or a no?", "Could you say yes, no or \"I don't know\"?"],
  },
};

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const NEGATIVE_VERB = { is: "isn't", has: "doesn't have", can: "can't" } as const;

function predicate({ say }: Concept, isTrue: boolean, language: Language): string {
  if (language === "es") return isTrue ? say.es : `no ${say.es}`;
  if (language === "pt") return isTrue ? say.pt : `não ${say.pt}`;
  const [verb, rest] = say.en;
  return `${isTrue ? verb : NEGATIVE_VERB[verb]} ${rest}`;
}

/** "My character has black hair and is a teacher." */
export function statement(
  facts: readonly { readonly concept: Concept; readonly isTrue: boolean }[],
  language: Language,
): string {
  const parts = [...new Set(facts.map(({ concept, isTrue }) => predicate(concept, isTrue, language)))];
  const last = parts.pop() ?? "";
  const list = parts.length > 0 ? `${parts.join(", ")} ${PHRASES[language].and} ${last}` : last;
  return language === "en" ? `My character ${list}.` : `${capitalize(list)}.`;
}

/** "Yes" and "no" answer the question as asked; the rest leaves no doubt about the fact. */
export function shortAnswer(
  concept: Concept,
  isTrue: boolean,
  negated: boolean,
  language: Language,
): string {
  const fact = predicate(concept, isTrue, language);
  const isYes = isTrue !== negated;
  if (language === "en") return `${isYes ? "Yes" : "No"}, my character ${fact}.`;
  if (language === "pt") return `${isYes ? "Sim" : "Não"}, ${fact}.`;
  return `${isYes ? "Sí" : "No"}, ${fact}.`;
}

export function questionAbout({ say }: Concept, language: Language): string {
  if (language === "es") return `¿Tu personaje ${say.es}?`;
  if (language === "pt") return `Seu personagem ${say.pt}?`;
  const [verb, rest] = say.en;
  if (verb === "has") return `Does your character have ${rest}?`;
  return `${verb === "is" ? "Is" : "Can"} your character ${rest}?`;
}
