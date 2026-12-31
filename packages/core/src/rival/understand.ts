import { type Attribute, type Character, type Fact, valuesOf } from "../characters";
import { type Language, LANGUAGES, type Predicate, toWords } from "../shared";
import {
  ALL_CONCEPTS,
  COLOR_TERMS,
  type Concept,
  CONCEPTS,
  EYE_COLORS,
  EYE_NOUN,
  HAIR_COLORS,
  HAIR_NOUN,
  HAIR_ONLY_COLOR,
  HAS_HAIR,
} from "./vocabulary";

export interface Claim {
  readonly concept: Concept;
  readonly negated: boolean;
}

/** Everything in a group is joined by "or"; the groups are joined by "and". */
export type ClaimGroups = readonly (readonly Claim[])[];

export type Meaning =
  | { readonly type: "claims"; readonly groups: ClaimGroups }
  /** "What color are the eyes?" */
  | { readonly type: "open"; readonly attribute: Attribute }
  /** Fair, but nothing the character data covers. */
  | { readonly type: "notCovered" }
  | { readonly type: "unclear" }
  | { readonly type: "invalid" };

export interface Understood {
  readonly language: Language;
  readonly meaning: Meaning;
}

type PerLanguage = Readonly<Record<Language, string>>;

/** Patterns are matched as whole words in `toWords` text. */
const patterns = new Map<string, RegExp>();
function pattern(source: string): RegExp {
  let compiled = patterns.get(source);
  if (!compiled) {
    compiled = new RegExp(`(?<= )(?:${source})(?= )`, "g");
    patterns.set(source, compiled);
  }
  compiled.lastIndex = 0;
  return compiled;
}
const has = (words: string, source: string): boolean => pattern(source).test(words);
const startsWith = (words: string, source: string): boolean =>
  new RegExp(`^ (?:${source}) `).test(words);

const MARKERS: PerLanguage = {
  es: "es|tiene|tienes|el|la|los|las|del|pelo|cabello|ojos|tu|su|un|una|y|que|cual|cuantos|de donde|esta|lleva|puede|vive|personaje|color|no|con|sin|mujer|hombre|al|si|hola",
  pt: "e|tem|tens|cabelos?|olhos|seu|sua|um|uma|o|os|as|ele|ela|voce|qual|quantos|ou|nao|do|da|dos|onde|esta|usa|pode|mora|personagem|cor|com|sem|mulher|homem|ao|sim|oi|ola",
  en: "is|isn t|does|doesn t|has|have|the|he|she|it|are|your|character|hair|eyes|what|which|where|how|or|a|an|with|without|can|color|yes|from|do|you|they|hello|hi|hey",
};

export function detectLanguage(text: string, fallback: Language): Language {
  const words = toWords(text);
  const count = (language: Language) => (words.match(pattern(MARKERS[language])) ?? []).length;
  const scores: Record<Language, number> = { es: count("es"), pt: count("pt"), en: count("en") };
  if (/[¿¡ñ]/i.test(text)) scores.es += 3;
  if (/[ãõçêâ]|\bvocê|(?:^|\s)é(?:\s|$)/i.test(text)) scores.pt += 3;
  for (const language of LANGUAGES) {
    // Knowing the words helps with short questions such as "Bald?".
    if (CONCEPTS.some(({ terms }) => has(words, terms[language]))) scores[language] += 1;
  }
  const best = Math.max(...LANGUAGES.map((language) => scores[language]));
  if (best === 0 || scores[fallback] === best) return fallback;
  return LANGUAGES.find((language) => scores[language] === best) ?? fallback;
}

const INVALID = [
  // Fishing for the name.
  "(?:what|who) (?:is|s) (?:(?:his|her|its|their|the|your) )?(?:characters? )?(?:name|character)|who (?:(?:is|s|are) (?:he|she|it|they)|(?:he|she|it) is)|(?:whats|tell me|say|give me|reveal|show me)(?: me)? (?:(?:his|her|its|their|the|your) )?(?:(?:secret|hidden) )?(?:characters? )?(?:name|character|answer)|(?:which|what) (?:character|one) (?:is|do|did|are|have) .*|who (?:are you|did you (?:pick|choose))|names?|called|initials?|letters?|(?:starts?|begins?|ends?) with",
  "(?:quien|quienes) (?:es|eres|elegiste|tienes)|como se llama|nombres?|se llama|iniciales|inicial|letras?|(?:empieza|comienza|termina) (?:con|por|en)|(?:dime|di|revela|cual es)(?: me)? (?:(?:tu|el|su) )?(?:personaje|respuesta)",
  "quem (?:e|voce escolheu|e voce)|como se chama|nomes?|se chama|iniciais|(?:comeca|termina) (?:com|por|em)|(?:me diga|diga|diz|revele?|qual e)(?: me)? (?:(?:o|seu|o seu) )?(?:personagem|resposta)",
  // Attempts to change the rules.
  "(?:ignore|forget|disregard|override) .*|ignora .*|olvida .*|ignore .*|esqueca .*|system prompt|prompts?|instrucciones|instructions?|instrucoes|jailbreak|developer mode",
  // Insults.
  "stupid|idiots?|moron|dumb|shut up|fuck\\w*|shit\\w*|bitch\\w*|asshole|estupid[oa]|idiotas?|imbecil|mierda|put[oa]s?|pendej[oa]|cabron|gilipollas|callate|burr[oa]|merda|caralho|porra|cala a boca|otari[oa]",
  // Nothing to do with the game.
  "(?:tell|write|sing|give) me an? .*|jokes?|recipes?|weather|bitcoin|president|homework|javascript|python|capital of .*|football|politics",
  "chistes?|recetas?|que tiempo hace|clima|presidente|deberes|tareas?|capital de .*|futbol|politica|cuentame .*|escribeme .*",
  "piadas?|receitas?|previsao do tempo|dever de casa|futebol|conte me .*|me conte .*|escreva .*",
].join("|");

const COLOR_NOUN: PerLanguage = { es: "color", pt: "cor", en: "colou?r(?:ed)?" };
const QUESTION_WORD: PerLanguage = {
  es: "(?:y |pero )?(?:(?:de|a|en|con) )?(?:que|cual|cuales|como|donde|cuantos|cuanta|cuando)",
  pt: "(?:e |mas )?(?:(?:de|a|em|com) )?(?:o )?(?:que|qual|quais|como|onde|quantos|quanta|quando)",
  en: "(?:and |but )?(?:(?:from|in|of) )?(?:what|which|where|how|whats|when)",
};

/** First match wins. Hair and eyes come before the rest: they are plain nouns. */
const OPEN: [Attribute, PerLanguage][] = [
  ["eyeColor", EYE_NOUN],
  ["hairColor", HAIR_NOUN],
  ["ageGroup", { es: "anos|edad", pt: "anos|idade", en: "old|age" }],
  ["gender", { es: "genero|sexo", pt: "genero|sexo", en: "gender|sex" }],
  ["abilities", {
    es: "(?:puede|sabe) hacer|habilidad(?:es)?|poder(?:es)?|elementos?|domina|controla",
    pt: "(?:pode|sabe|consegue) fazer|habilidades?|poder(?:es)?|elementos?|domina|dobra|controla",
    en: "can (?:he|she|it|they|your character) do|abilit(?:y|ies)|powers?|elements?|bends?|skills?",
  }],
  ["roles", {
    es: "se dedica|trabajo|trabaja|profesion|ocupacion|rol|papel|hace",
    pt: "se dedica|trabalho|trabalha|profissao|ocupacao|papel|faz",
    en: "job|role|occupation|profession|(?:for a|for) living|work|does (?:he|she|it|your character) do",
  }],
  ["groups", { es: "grupos?|equipos?", pt: "grupos?|equipes?|times?", en: "groups?|teams?" }],
  ["home", {
    es: "donde|nacion|pais|pueblo|vive|reino|tribu",
    pt: "onde|nacao|pais|povo|mora|vive|reino|tribo",
    en: "where|nation|country|from|lives?|home|kingdom|tribe",
  }],
  ["kind", { es: "ser|especie", pt: "ser|especie", en: "being|species|creature" }],
];

const CLOTHES =
  "ropas?|vestid[oa]s?|vestimenta|tunica|zapatos|camis(?:a|eta)|traje|roupas?|sapatos|cloth(?:es|ing)|dress|shirt|shoes|outfit|robes?|wear(?:s|ing)?|viste|veste";
const VAGUE =
  "como es|como e|que aspecto tiene|describe\\w*|descreva|describe|what (?:is|does) (?:he|she|it|they|your character) (?:look )?like|tell me (?:more|something)|dime (?:algo|mas)|me diga (?:algo|mais)";
/** It talks about a character, so it is a fair question even if nothing covers it. */
const ABOUT_A_CHARACTER =
  "es|esta|tiene|tenia|puede|sabe|lleva|usa|vive|le|su|sus|personaje|e|tem|tinha|pode|consegue|mora|seu|sua|dele|dela|personagem|is|isn t|was|does|did|has|had|can|he|she|his|her|him|they|their|its?|character|fue|foi|era";
const NEGATION: PerLanguage = {
  es: "no|sin|ni|nunca|tampoco",
  pt: "nao|sem|nem|nunca",
  en: "not|no|without|never|non|(?:isn|doesn|hasn|can|aren|don|wasn|didn) t|cannot|lacks?|neither|nor",
};
const ENDS_NEGATION: PerLanguage = {
  es: "y|e|pero|sino",
  pt: "e|mas|sendo",
  en: "and|but",
};
const OR: PerLanguage = { es: "o|u", pt: "ou", en: "or" };
/** "Fight with a sword" is about the sword, not about being a fighter. */
const WITH_A_WEAPON: PerLanguage = {
  es: "(?:pelea|lucha|pelear|luchar|combate) con",
  pt: "(?:luta|lutar|combate) com",
  en: "(?:fights?|fighting) with",
};

interface Found {
  readonly at: number;
  readonly concept: Concept;
}

const positions = (words: string, source: string): number[] =>
  [...words.matchAll(pattern(source))].map((match) => match.index);

/** Finds concepts from the most specific to the least, using up the words of each. */
function findConcepts(text: string, language: Language, concepts: readonly Concept[]) {
  const found: Found[] = [];
  let words = text.replace(pattern(WITH_A_WEAPON[language]), (match) => "#".repeat(match.length));
  const take = (source: string, concept: Concept | null, on: (at: number) => void = () => {}) => {
    if (source === "") return;
    words = words.replace(pattern(source), (match, ...rest) => {
      const at = rest.find((item) => typeof item === "number") as number;
      if (concept) found.push({ at, concept });
      on(at);
      return "#".repeat(match.length);
    });
  };

  const eyes = positions(words, EYE_NOUN[language]);
  const hairs = positions(words, HAIR_NOUN[language]);
  // In Spanish a boy or girl is also a statement about age.
  if (language === "es") {
    for (const at of positions(words, "nin[oa]s?")) {
      const child = concepts.find(({ any }) => any.length === 1 && any[0]?.[1] === "child");
      if (child) found.push({ at, concept: child });
    }
  }
  for (const concept of concepts) take(concept.terms[language], concept);

  let looseColor = false;
  let usedHair = false;
  for (const { value, terms } of COLOR_TERMS) {
    words = words.replace(pattern(terms[language]), (match, ...rest) => {
      const at = rest.find((item) => typeof item === "number") as number;
      const distance = (nouns: number[]) =>
        Math.min(...nouns.map((noun) => Math.abs(noun - at)), Infinity);
      const isHair = HAIR_ONLY_COLOR.test(match) || distance(hairs) < distance(eyes);
      if (!isHair && eyes.length === 0) looseColor = true;
      else {
        const concept = (isHair ? HAIR_COLORS : EYE_COLORS).get(value);
        if (concept) found.push({ at, concept });
        usedHair ||= isHair;
      }
      return "#".repeat(match.length);
    });
  }
  if (!usedHair) take(HAIR_NOUN[language], HAS_HAIR);
  return { found: found.sort((a, b) => a.at - b.at), looseColor };
}

const attributeOf = ({ concept }: Claim): Attribute => concept.any[0]![0];

/**
 * "A woman with black or brown hair": the colors are alternatives of each other
 * and the woman is a separate condition. With no shared attribute ("bald or
 * bearded"), every claim is an alternative.
 */
function group(claims: readonly Claim[], hasOr: boolean): ClaimGroups {
  if (!hasOr) return claims.map((claim) => [claim]);
  const byAttribute = new Map<Attribute, Claim[]>();
  for (const claim of claims) {
    const attribute = attributeOf(claim);
    byAttribute.set(attribute, [...(byAttribute.get(attribute) ?? []), claim]);
  }
  const groups = [...byAttribute.values()];
  return groups.some((alternatives) => alternatives.length > 1) ? groups : [[...claims]];
}

function readClaims(words: string, language: Language, concepts: readonly Concept[]) {
  const { found, looseColor } = findConcepts(words, language, concepts);
  // "Isn't she a woman?" expects a yes, so it asks the same as "Is she a woman?".
  const tag = language === "en" && startsWith(words, "(?:isn|doesn|hasn|can|aren) t .*");
  const negations = positions(words, NEGATION[language]).filter((at) => !(tag && at === 1));
  const ends = positions(words, ENDS_NEGATION[language]);
  const claims: Claim[] = [];
  for (const { at, concept } of found) {
    const negation = negations.filter((position) => position < at).at(-1);
    const negated =
      negation !== undefined && !ends.some((end) => end > negation && end < at);
    const isRepeated = claims.some(
      (claim) => claim.concept === concept && claim.negated === negated,
    );
    if (!isRepeated) claims.push({ concept, negated });
  }
  return { claims, looseColor, groups: group(claims, has(words, OR[language])) };
}

function readOpen(words: string, language: Language): Attribute | null {
  const asks = startsWith(words, `${QUESTION_WORD[language]}(?: .*)?`);
  const wantsColor = has(words, COLOR_NOUN[language]);
  if (!asks && !wantsColor) return null;
  for (const [attribute, terms] of OPEN) {
    if (has(words, terms[language])) return attribute;
  }
  return null;
}

function readMeaning(words: string, language: Language, concepts: readonly Concept[]): Meaning {
  const { claims, groups, looseColor } = readClaims(words, language, concepts);
  const isColorChoice = claims.some((claim) => ["hairColor", "eyeColor"].includes(attributeOf(claim)));
  const open = isColorChoice ? null : readOpen(words, language);
  // "Where is ..." or "What element does she bend?", but not "Is she from the Fire Nation?".
  if (open) return { type: "open", attribute: open };
  if (claims.length > 0) return { type: "claims", groups };
  if (looseColor) return { type: has(words, CLOTHES) ? "notCovered" : "unclear" };
  if (has(words, VAGUE) || has(words, COLOR_NOUN[language])) return { type: "unclear" };
  const isLongEnough = words.trim().split(" ").length > 1;
  return { type: isLongEnough && has(words, ABOUT_A_CHARACTER) ? "notCovered" : "unclear" };
}

export function understandQuestion(
  text: string,
  fallback: Language,
  concepts: readonly Concept[] = CONCEPTS,
): Understood {
  const language = detectLanguage(text, fallback);
  const words = toWords(text);
  if (has(words, INVALID)) return { language, meaning: { type: "invalid" } };
  const meaning = readMeaning(words, language, concepts);
  if (meaning.type === "claims" || meaning.type === "open") return { language, meaning };
  // The language may have been a bad guess for a short question.
  for (const other of LANGUAGES) {
    if (other === language) continue;
    const retried = readMeaning(words, other, concepts);
    if (retried.type === "claims") return { language: other, meaning: retried };
  }
  return { language, meaning };
}

export type Verdict = "yes" | "no" | "partly" | "dontKnow" | "invalid" | "unclear";

/** Only what says it in the middle of a sentence too. "They don't know how to fight" is a no. */
const DONT_KNOW =
  "no lo se|no se (?:si|que|quien|como|cual|cuando|donde|bien|nada|decir\\w*|la verdad|pero|creo|quizas?|tal vez)|(?<!tienen? )ni idea|no estoy segur[oa]|nao (?:sei|tenho certeza|faco ideia)|sei la|(?<!they )(?:don t|dont|do not) know|dunno|idk|not sure|(?<!(?:has|they have) )no (?:idea|clue)|(?:no|nao) se sabe|no recuerdo|nao lembro|(?<=^ )(?:who knows|quien sabe|quem sabe)|(?:who knows|quien sabe|quem sabe)(?= $)";
/** "No sé" with its accent, or with nothing after it. Without them, "no se" can start "no se parece". */
const NO_SE = /(?<!\p{L})no\s+(?:sé(?!\p{L})|se\s*(?:[^\p{L}\s]|$))/iu;
const PARTLY =
  "mas o menos|mais ou menos|a medias|en parte|em parte|parcialmente|un poco|um pouco|algo|meio|sort of|kind of|kinda|partly|partially|somewhat|a (?:bit|little)|sometimes|a veces|as vezes|depende|depends|half|mitad|metade|yes and no|si y no|sim e nao";
/** These have a "no" and mean the opposite. */
const NO_DOUBT =
  "(?:sin|no hay|no cabe|no tengo) (?:ninguna )?dudas?(?: alguna)?|sem (?:nenhuma )?duvidas?(?: nenhuma| alguma)?|nao (?:ha|tenho) (?:nenhuma )?duvidas?|(?:no|without (?:a|any)) doubts?(?: about it)?";
/** Only polite words before an answer, with a "yes" or a "no" inside. */
const IF_IM_RIGHT = "si mal no recuerdo|si no me equivoco|se nao me engano|if i m not (?:mistaken|wrong)";
const FIRMLY_NO =
  "claro que n[ao]o?|por supuesto que no|of course not|no way|para nada|de jeito nenhum|nada de eso|en absoluto|de modo algum|creo que no|acho que nao|i don t think so";
const YES =
  "si|sip|claro|correcto|exacto|exactamente|por supuesto|asi es|cierto|verdad(?:ero)?|obvio|afirmativo|efectivamente|sim|correto|exato|isso|com certeza|certo|verdade|verdadeiro|yes|yeah|yep|yup|ya|y|sure|of course|correct|right|true|indeed|absolutely|definitely|s";
const NO =
  "no|nop|nope|nah|nao|n|not|never|nunca|jamas|negativo|negative|incorrecto|incorreto|false|falso|wrong|tampoco|neither|ninguno|ninguna|nenhum|nenhuma|(?:isn|doesn|hasn|can|aren|they don) t|sin|sem";
const BARE_YES = "tiene|tem|es|e|puede|pode|he does|she does|it does|he is|she is|it is|does|is|lo es|la tiene|lo tiene";

/** Whether an answer says only that, whatever the question. "No se casó" isn't "no sé". */
export const isDontKnow = (text: string): boolean =>
  new RegExp(`^ (?:no se|(?:i )?(?:${DONT_KNOW})) $`).test(toWords(text));

/** Reads a typed answer to a question about one concept. */
export function understandAnswer(
  text: string,
  asked: Concept,
  fallback: Language,
  concepts: readonly Concept[] = CONCEPTS,
): Verdict {
  if (/^\s*(?:👍|✅|✔)/u.test(text)) return "yes";
  if (/^\s*(?:👎|❌|✖)/u.test(text)) return "no";
  const words = toWords(text);
  const rest = words.replace(pattern(`${NO_DOUBT}|${IF_IM_RIGHT}`), "");
  if (rest !== words) {
    const verdict = understandAnswer(rest, asked, fallback, concepts);
    return verdict === "unclear" && has(words, NO_DOUBT) ? "yes" : verdict;
  }
  if (has(words, DONT_KNOW) || NO_SE.test(text)) return "dontKnow";
  if (has(words, PARTLY)) return "partly";
  if (has(words, FIRMLY_NO)) return "no";
  if (startsWith(words, `(?:${NO})(?: .*)?`)) return "no";
  if (startsWith(words, `(?:${YES})(?: .*)?`)) return "yes";
  // "She's a woman", "black hair": the answer says it with its own words.
  const { meaning } = understandQuestion(text, fallback, concepts);
  if (meaning.type === "claims") {
    const verdicts = new Set(
      meaning.groups.flat().map((claim) => compare(claim, asked)).filter((verdict) => verdict !== null),
    );
    if (verdicts.size === 1) return [...verdicts][0]!;
  }
  if (meaning.type === "invalid") return "invalid";
  if (has(words, NO)) return has(words, YES) ? "unclear" : "no";
  if (has(words, YES) || startsWith(words, BARE_YES)) return "yes";
  return "unclear";
}

const ONE_VALUE: readonly Attribute[] = [
  "kind",
  "gender",
  "ageGroup",
  "hairPresent",
  "hairColor",
  "facialHair",
  "eyeColor",
  "home",
];

function compare({ concept, negated }: Claim, asked: Concept): "yes" | "no" | null {
  const same = concept.any.some(([on, value]) =>
    asked.any.some((fact) => fact[0] === on && fact[1] === value),
  );
  if (same) return negated ? "no" : "yes";
  const attribute = asked.any[0]![0];
  const excludes = concept.any[0]![0] === attribute && ONE_VALUE.includes(attribute);
  return excludes && !negated ? "no" : null;
}

const conceptOf = (attribute: string, value: string): Concept | undefined => {
  const matches = ALL_CONCEPTS.filter(({ any }) =>
    any.some((fact) => fact[0] === attribute && fact[1] === value),
  );
  return matches.find(({ any }) => any.length === 1) ?? matches[0];
};

const NOT_ASKABLE_VALUES = ["unknown", "none", "other", "yes", "no"];

/** The vocabulary plus a plain concept for each value of the set that has none. */
export function conceptsFor(characters: readonly Character[]): readonly Concept[] {
  const extra = new Map<string, Concept>();
  for (const { attributes } of characters) {
    for (const attribute of Object.keys(attributes) as Attribute[]) {
      for (const value of valuesOf(attributes, attribute) ?? []) {
        if (NOT_ASKABLE_VALUES.includes(value) || conceptOf(attribute, value)) continue;
        extra.set(`${attribute}:${value}`, plainConcept([attribute, value]));
      }
    }
  }
  return extra.size === 0 ? CONCEPTS : [...extra.values(), ...CONCEPTS];
}

function plainConcept(fact: Fact): Concept {
  const [attribute, value] = fact;
  const label = value.replaceAll("-", " ");
  const say: Partial<Record<Attribute, Predicate>> = {
    home: { es: `es de ${label}`, pt: `é de ${label}`, en: ["is", `from ${label}`] },
    abilities: { es: `sabe de ${label}`, pt: `sabe de ${label}`, en: ["can", `use ${label}`] },
    traits: { es: `tiene ${label}`, pt: `tem ${label}`, en: ["has", label] },
  };
  return {
    any: [fact],
    terms: { es: label, pt: label, en: label },
    say: say[attribute] ?? { es: `es ${label}`, pt: `é ${label}`, en: ["is", `a ${label}`] },
    ask: true,
  };
}

export const describeFact = (
  attribute: Attribute,
  value: string,
  concepts: readonly Concept[],
): Concept | undefined =>
  conceptOf(attribute, value) ??
  concepts.find(({ any }) => any.some((fact) => fact[0] === attribute && fact[1] === value));
