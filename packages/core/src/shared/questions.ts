import type { Language } from "./language";
import { can, eyesOf, hairOf, has, is, type Predicate, questionAbout, wears } from "./sayings";

/**
 * The questions that two people can ask each other. Nobody writes them, so each person reads them in
 * their language.
 *
 * The code of a question is its facts, joined by "+". It is true for a character when any of them is. The
 * codes are in the saved games, so moving a question to another place is safe, but changing its code isn't.
 *
 * No text can name a character or be rude about a body, and each one needs a clear yes or no.
 */
const BY_TOPIC = {
  hairAndEyes: {
    "hairColor:black": hairOf("black"),
    "hairColor:brown": hairOf("brown"),
    "hairColor:gray": hairOf("gray"),
    "hairColor:white": hairOf("white"),
    "hairPresent:no": is("es calvo o lleva la cabeza rapada", "é careca", "bald"),
    "traits:long-hair": has("tiene el pelo largo", "tem cabelo comprido", "long hair"),
    "traits:short-hair": has("tiene el pelo corto", "tem cabelo curto", "short hair"),
    "traits:messy-hair": has("tiene el pelo despeinado", "tem cabelo bagunçado", "messy hair"),
    "traits:ponytail": has("lleva una cola de caballo", "usa rabo de cavalo", "a ponytail"),
    "traits:braids+traits:long-braid": has("lleva alguna trenza", "usa alguma trança", "braided hair"),
    "traits:topknot": has("lleva un moño en lo alto de la cabeza", "usa um coque no alto da cabeça", "a bun on top of the head"),
    "traits:hair-buns": has("lleva dos moños", "usa dois coques", "two hair buns"),
    "traits:hair-loops": has("lleva dos mechones recogidos a los lados de la cara", "usa duas mechas presas dos lados do rosto", "two loops of hair beside the face"),
    "eyeColor:blue": eyesOf("blue"),
    "eyeColor:brown": eyesOf("brown"),
    "eyeColor:gold": eyesOf("gold"),
    "eyeColor:gray": eyesOf("gray"),
    "eyeColor:green": eyesOf("green"),
    "traits:clouded-eyes": is("es una persona ciega", "é uma pessoa cega", "blind"),
  },
  faceAndBody: {
    "facialHair:yes": has("tiene barba o bigote", "tem barba ou bigode", "a beard or a mustache"),
    "traits:long-beard": has("tiene la barba larga", "tem barba comprida", "a long beard"),
    "traits:sideburns": has("tiene patillas", "tem costeletas", "sideburns"),
    "traits:wrinkles": has("tiene arrugas", "tem rugas", "wrinkles"),
    "traits:wide-smile": has("tiene una gran sonrisa", "tem um grande sorriso", "a big smile"),
    "traits:scar-on-face": has("tiene una cicatriz en la cara", "tem uma cicatriz no rosto", "a scar on the face"),
    "traits:face-paint": has("lleva la cara pintada", "tem o rosto pintado", "face paint"),
    "traits:tattoo+traits:arrow-tattoos+traits:forehead-tattoo": has("tiene algún tatuaje", "tem alguma tatuagem", "a tattoo"),
    "traits:arrow-tattoos": has("tiene tatuajes de flechas", "tem tatuagens de flechas", "arrow tattoos"),
    "traits:forehead-tattoo": has("tiene un ojo tatuado en la frente", "tem um olho tatuado na testa", "an eye tattooed on the forehead"),
    "traits:muscular": is("tiene muchos músculos", "tem muitos músculos", "muscular"),
    "traits:very-tall": is("es una persona muy alta", "é uma pessoa muito alta", "very tall"),
    "traits:wheelchair": is("va en silla de ruedas", "usa cadeira de rodas", "in a wheelchair"),
    "traits:metal-arm+traits:metal-leg": has("tiene un brazo o una pierna de metal", "tem um braço ou uma perna de metal", "a metal arm or leg"),
    "traits:very-large": is("es más grande que una persona", "é maior do que uma pessoa", "bigger than a person"),
    "traits:fur": has("tiene pelaje", "tem pelagem", "fur"),
    "traits:feathers": has("tiene plumas", "tem penas", "feathers"),
    "traits:wings": has("tiene alas", "tem asas", "wings"),
    "traits:horns": has("tiene cuernos", "tem chifres", "horns"),
    "traits:six-legs+traits:many-legs": has("tiene más de cuatro patas", "tem mais de quatro patas", "more than four legs"),
  },
  clothes: {
    "traits:glasses": wears("lleva gafas", "usa óculos", "glasses"),
    "traits:wide-hat+traits:headdress+traits:helmet": wears("lleva sombrero, casco o algo parecido", "usa chapéu, capacete ou algo parecido", "a hat, a helmet or something similar"),
    "traits:helmet": wears("lleva casco", "usa capacete", "a helmet"),
    "traits:headband": wears("lleva una cinta en la cabeza", "usa uma faixa na cabeça", "a headband"),
    "traits:necklace": wears("lleva un collar", "usa um colar", "a necklace"),
    "traits:pink-clothes": wears("viste de rosa", "usa roupa rosa", "pink clothes"),
    "traits:barefoot": is("va sin zapatos", "anda sem sapatos", "barefoot"),
    "traits:bare-chest": is("va sin camiseta", "anda sem camisa", "shirtless"),
  },
  homeAndGroups: {
    "home:fire-nation": is("es de la Nación del Fuego", "é da Nação do Fogo", "from the Fire Nation"),
    "home:water-tribe": is("es de la Tribu Agua", "é da Tribo da Água", "from the Water Tribe"),
    "home:earth-kingdom": is("es del Reino Tierra", "é do Reino da Terra", "from the Earth Kingdom"),
    "home:air-nomads": is("es de los Nómadas Aire", "é dos Nômades do Ar", "from the Air Nomads"),
    "groups:southern-water-tribe": is("es de la Tribu Agua del Sur", "é da Tribo da Água do Sul", "from the Southern Water Tribe"),
    "groups:northern-water-tribe": is("es de la Tribu Agua del Norte", "é da Tribo da Água do Norte", "from the Northern Water Tribe"),
    "groups:foggy-swamp-tribe": is("es de la tribu del pantano", "é da tribo do pântano", "from the swamp tribe"),
    "groups:team-avatar": is("es del equipo Avatar", "é da equipe Avatar", "in Team Avatar"),
    "groups:fire-nation-royal-family": is("es de la familia real de la Nación del Fuego", "é da família real da Nação do Fogo", "from the Fire Nation royal family"),
    "groups:fire-nation-navy": is("es de la marina de la Nación del Fuego", "é da marinha da Nação do Fogo", "in the Fire Nation navy"),
    "groups:beifong-family": is("es de la familia Beifong", "é da família Beifong", "in the Beifong family"),
    "groups:order-of-the-white-lotus": is("es de la Orden del Loto Blanco", "é da Ordem do Lótus Branco", "in the Order of the White Lotus"),
    "groups:freedom-fighters": is("es de los luchadores por la libertad", "é dos lutadores da liberdade", "a freedom fighter"),
    "groups:dai-li": is("es del Dai Li", "é do Dai Li", "in the Dai Li"),
    "groups:earth-rumble": is("compite en torneos de lucha", "compete em torneios de luta", "a wrestler"),
  },
  abilities: {
    "abilities:airbending+abilities:waterbending+abilities:earthbending+abilities:firebending": can("domina algún elemento", "domina algum elemento", "bend an element"),
    "abilities:airbending": can("domina el aire", "domina o ar", "bend air"),
    "abilities:waterbending": can("domina el agua", "domina a água", "bend water"),
    "abilities:earthbending": can("domina la tierra", "domina a terra", "bend earth"),
    "abilities:firebending": can("domina el fuego", "domina o fogo", "bend fire"),
    "abilities:metalbending": can("controla el metal", "controla o metal", "bend metal"),
    "abilities:bloodbending": can("controla la sangre", "controla o sangue", "bend blood"),
    "abilities:lightning": can("lanza rayos", "lança raios", "use lightning"),
    "abilities:combustion": can("provoca explosiones", "provoca explosões", "cause explosions"),
    "abilities:swordsmanship+abilities:knife-throwing+abilities:knife-fighting+abilities:boomerang+abilities:fan-fighting+abilities:archery+abilities:whip-fighting": can("usa armas", "usa armas", "use weapons"),
    "abilities:swordsmanship": can("pelea con espada", "luta com espada", "fight with a sword"),
    "abilities:knife-throwing+abilities:knife-fighting": can("pelea con cuchillos", "luta com facas", "fight with knives"),
    "abilities:archery+roles:archer": can("usa arco y flechas", "usa arco e flecha", "use a bow and arrows"),
    "abilities:boomerang": can("pelea con bumerán", "luta com bumerangue", "fight with a boomerang"),
    "abilities:whip-fighting": can("pelea con látigo", "luta com chicote", "fight with a whip"),
    "abilities:fan-fighting": can("pelea con abanicos", "luta com leques", "fight with hand fans"),
    "abilities:chi-blocking": can("bloquea el chi", "bloqueia o chi", "block chi"),
    "abilities:acrobatics": can("hace acrobacias", "faz acrobacias", "do acrobatics"),
    "abilities:healing+roles:healer": can("sabe curar heridas", "sabe curar feridas", "heal wounds"),
    "abilities:flight+traits:wings": can("puede volar sin ayuda", "consegue voar sem ajuda", "fly without help"),
    "abilities:shape-changing+traits:changing-face+abilities:face-stealing": can("puede cambiar de forma o de cara", "consegue mudar de forma ou de rosto", "change shape or face"),
    "abilities:paralyzing-tongue": can("paraliza con la lengua", "paralisa com a língua", "paralyze with the tongue"),
  },
  lifeAndWork: {
    "roles:avatar": is("es un Avatar", "é um Avatar", "an Avatar"),
    "roles:royal+roles:ruler": is("es de la realeza o gobierna", "é da realeza ou governa", "royalty or a ruler"),
    "roles:noble": is("es de una familia noble", "é de uma família nobre", "from a noble family"),
    "roles:leader+roles:ruler": is("lidera a su gente", "lidera o seu povo", "a leader"),
    "roles:soldier+roles:general+roles:admiral": is("es militar", "é militar", "in the military"),
    "roles:warrior+roles:fighter": is("es guerrero o guerrera", "é guerreiro ou guerreira", "a fighter"),
    "roles:teacher": is("enseña a otras personas", "ensina outras pessoas", "a teacher"),
    "roles:monk": is("es monje o monja", "é monge ou monja", "a monk or a nun"),
    "roles:guardian": is("protege un lugar", "protege um lugar", "the guardian of a place"),
    "roles:scholar+roles:inventor+roles:student": is("estudia o inventa cosas", "estuda ou inventa coisas", "a student, a scholar or an inventor"),
    "roles:performer": is("es artista", "é artista", "a performer"),
    "roles:merchant": is("vende cosas", "vende coisas", "a seller"),
    "roles:tea-maker": is("prepara té", "prepara chá", "a tea maker"),
    "roles:swordsmith": is("fabrica espadas", "fabrica espadas", "a sword maker"),
    "roles:guide": is("trabaja como guía", "trabalha como guia", "a guide"),
    "roles:messenger": is("lleva mensajes", "leva mensagens", "a messenger"),
    "roles:fortune-teller": is("predice el futuro", "prevê o futuro", "a fortune teller"),
    "roles:bounty-hunter+roles:assassin": is("gana dinero persiguiendo a otras personas", "ganha dinheiro perseguindo outras pessoas", "paid to chase other people"),
    "roles:fugitive": is("escapó de la cárcel", "fugiu da prisão", "an escaped prisoner"),
    "roles:refugee": is("es refugiado o refugiada", "é refugiado ou refugiada", "a refugee"),
  },
  ageAndKind: {
    "ageGroup:child": is("tiene menos de trece años", "é criança", "a child"),
    "ageGroup:teen": is("es adolescente", "é adolescente", "a teenager"),
    "ageGroup:adult+ageGroup:elder": is("es mayor de edad", "é maior de idade", "grown up"),
    "ageGroup:elder": is("es anciano o anciana", "é uma pessoa idosa", "an elderly person"),
    "gender:female": is("es de género femenino", "é do gênero feminino", "female"),
    "gender:male": is("es de género masculino", "é do gênero masculino", "male"),
    "kind:human": is("es un ser humano", "é um ser humano", "human"),
    "kind:animal": is("es un animal", "é um animal", "an animal"),
    "kind:spirit": is("es un espíritu", "é um espírito", "a spirit"),
  },
} as const satisfies Readonly<Record<string, Readonly<Record<string, Predicate>>>>;

/** In the order of the screens. */
export type Topic = keyof typeof BY_TOPIC;
export type QuestionCode = { [In in Topic]: keyof (typeof BY_TOPIC)[In] }[Topic];

export interface ReadyQuestion {
  readonly code: QuestionCode;
  readonly topic: Topic;
}

export const QUESTIONS = Object.entries(BY_TOPIC).flatMap(([topic, sayings]) =>
  Object.keys(sayings).map((code) => ({ code, topic })),
) as readonly ReadyQuestion[];

export const QUESTION_CODES = QUESTIONS.map(({ code }) => code);

const SAYINGS = Object.assign({}, ...Object.values(BY_TOPIC)) as Readonly<Record<QuestionCode, Predicate>>;

/** What a question says of a character, also for a sentence that isn't a question. */
export const sayingOf = (code: QuestionCode): Predicate => SAYINGS[code];

export const questionText = (code: QuestionCode, language: Language): string =>
  questionAbout(SAYINGS[code], language);
