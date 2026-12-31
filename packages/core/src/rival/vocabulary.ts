import { type Fact, factsOf } from "../characters";
import { type Color, eyesOf, hairOf, type Language, type Predicate, type QuestionCode, sayingOf } from "../shared";

export interface Concept {
  /** True for a character when any of these facts is. */
  readonly any: readonly Fact[];
  /** Patterns over `toWords` text: lowercase, no accents or punctuation. */
  readonly terms: Readonly<Record<Language, string>>;
  readonly say: Predicate;
  /** The scripted rival may ask about it: a player can tell from the picture or the show. */
  readonly ask: boolean;
}

/**
 * What isn't a ready-made question between two people: it names a character, it is rude about a body, no
 * character has it, or it is too close to another one.
 */
const ONLY_FOR_THE_RIVAL = {
  "groups:kyoshi-warriors": { es: "es de las guerreras Kyoshi", pt: "é das guerreiras Kyoshi", en: ["is", "a Kyoshi warrior"] },
  "groups:azulas-team": { es: "es del equipo de Azula", pt: "é da equipe da Azula", en: ["is", "in Azula's team"] },
  "home:spirit-world": { es: "es del mundo de los espíritus", pt: "é do mundo dos espíritos", en: ["is", "from the spirit world"] },
  "hairPresent:yes": { es: "tiene pelo en la cabeza", pt: "tem cabelo", en: ["has", "hair"] },
  "traits:headdress": { es: "lleva un tocado", pt: "usa um adorno na cabeça", en: ["has", "a headdress"] },
  "traits:heavy-build": { es: "es de complexión grande", pt: "tem o corpo robusto", en: ["has", "a heavy build"] },
  "roles:animal-companion": { es: "es un animal de compañía", pt: "é um animal de estimação", en: ["is", "an animal companion"] },
  "roles:nomad": { es: "viaja sin hogar fijo", pt: "viaja sem lar fixo", en: ["is", "a nomad"] },
  "roles:official+roles:assistant+roles:sentry": { es: "trabaja para el gobierno o de asistente", pt: "trabalha para o governo ou como assistente", en: ["is", "an official or assistant"] },
  "ageGroup:child+ageGroup:teen": { es: "es joven", pt: "é jovem", en: ["is", "young"] },
  "ageGroup:adult": { es: "es una persona adulta", pt: "é uma pessoa adulta", en: ["is", "an adult"] },
  "gender:other": { es: "es de otro género", pt: "é de outro gênero", en: ["is", "of another gender"] },
} as const satisfies Readonly<Record<string, Predicate>>;

type Row = [
  /** Of a ready-made question, which also says it, or of the list above. */
  code: QuestionCode | keyof typeof ONLY_FOR_THE_RIVAL,
  terms: [es: string, pt: string, en: string],
  ask?: "ask",
];

/**
 * Order matters: a match uses up its words, so longer expressions go first
 * ("water tribe" before "water"). Hair and eye colors are matched apart, in
 * `understand.ts`, because the same word serves both.
 */
const ROWS: Row[] = [
  // Groups
  ["groups:southern-water-tribe", ["tribu (?:del )?agua (?:del )?sur|polo sur", "tribo da agua do sul|polo sul", "southern water tribe|water tribe (?:of|from|in) the south|south pole"], "ask"],
  ["groups:northern-water-tribe", ["tribu (?:del )?agua (?:del )?norte|polo norte", "tribo da agua do norte|polo norte", "northern water tribe|water tribe (?:of|from|in) the north|north pole"], "ask"],
  ["groups:foggy-swamp-tribe", ["pantano", "pantano", "swamp"]],
  ["groups:fire-nation-royal-family", ["familia real(?: de la nacion del fuego)?", "familia real(?: da nacao do fogo)?", "(?:fire nation )?royal family(?: of the fire nation)?"], "ask"],
  ["groups:fire-nation-navy", ["marina", "marinha", "navy"]],
  ["groups:order-of-the-white-lotus", ["(?:orden del )?loto(?: blanco)?", "(?:ordem d[ao] )?lotus(?: branc[ao])?", "(?:order of the )?(?:white )?lotus"], "ask"],
  ["groups:team-avatar", ["(?:equipo|grupo)(?: del?)? avatar|(?:amig[oa]|companer[oa])s? del avatar", "(?:equipe|time|grupo|turma)(?: do)? avatar|amig[oa]s? do avatar", "team avatar|avatar s (?:team|group|friends?|gang)|gaang"], "ask"],
  ["groups:kyoshi-warriors", ["guerrer[oa]s?(?: de)? kyoshi", "guerreir[oa]s?(?: de)? kyoshi", "kyoshi warriors?"]],
  ["groups:azulas-team", ["(?:equipo|grupo|amigas?) de azula", "(?:equipe|grupo|amigas?) d[ae] azula", "azula s (?:team|group|friends?)"]],
  ["groups:beifong-family", ["(?:familia )?bei ?fong", "(?:familia )?bei ?fong", "bei ?fong(?: family)?"]],
  ["groups:dai-li", ["dai li", "dai li", "dai li"]],
  ["groups:freedom-fighters", ["(?:luchador|guerrer)\\w* (?:de|por) la libertad|guerriller[oa]s?", "(?:lutador|combatente|guerreir)\\w* (?:da|pela) liberdade", "freedom fighters?"], "ask"],
  ["groups:earth-rumble", ["earth rumble|torneos? de lucha", "earth rumble|torneios? de luta", "earth rumble|wrestler|wrestling"]],
  // Homes
  ["home:fire-nation", ["nacion (?:del )?fuego", "nacao d[oe] fogo", "fire (?:nation|kingdom)"], "ask"],
  ["home:water-tribe", ["tribus? (?:del )?agua", "tribos? d[ae] agua", "water (?:tribes?|nation)"], "ask"],
  ["home:earth-kingdom", ["reino (?:de la |de )?tierra|ba sing se", "reino da terra|ba sing se", "earth (?:kingdom|nation)|ba sing se"], "ask"],
  ["home:air-nomads", ["(?:nomadas?|templos?)(?: del)? aire", "(?:nomades?|templos?) do ar", "air (?:nomads?|temples?|nation)"], "ask"],
  ["home:spirit-world", ["mundo (?:de los )?espiritus?|mundo espiritual", "mundo (?:dos )?espiritos?|mundo espiritual", "spirit world"]],
  // Hair and face
  ["traits:long-beard", ["barba larga", "barba (?:longa|comprida)", "long beard"]],
  ["facialHair:yes", ["barbas?|bigotes?|barbud[oa]|perilla|(?:vello|pelo) facial", "barbas?|bigodes?|barbud[oa]|cavanhaque|pelos? (?:facia(?:l|is)|no rosto)", "beards?|bearded|mou?stache|goatee|facial hair"], "ask"],
  ["traits:sideburns", ["patillas", "costeletas", "sideburns"]],
  ["traits:long-hair", ["(?:pelo|cabello) (?:es )?(?:muy )?largo|melena", "cabelos? (?:e )?(?:muito )?(?:longos?|compridos?)", "(?:very )?long hair(?:ed)?|hair (?:is )?long"], "ask"],
  ["traits:short-hair", ["(?:pelo|cabello) (?:es )?(?:muy )?corto", "cabelos? (?:e )?(?:muito )?curtos?", "(?:very )?short hair(?:ed)?|hair (?:is )?short"], "ask"],
  ["traits:messy-hair", ["(?:pelo |cabello )?(?:despeinad[oa]|desordenado|alborotado)", "(?:cabelo )?(?:baguncado|despentead[oa])", "messy hair|messy"]],
  ["traits:ponytail", ["coletas?|cola de caballo", "rabo de cavalo", "pony ?tail"]],
  ["traits:topknot", ["mono alto|mono(?: en la cabeza)?", "coque alto|coque", "top ?knot"]],
  ["traits:braids+traits:long-braid", ["trenzas?", "trancas?", "braids?|braided"]],
  ["traits:hair-buns", ["monos|monitos", "coques", "(?:hair )?buns?"]],
  ["traits:hair-loops", ["lazos (?:de|en el) pelo", "mechas presas", "hair loops?"]],
  ["hairPresent:no", ["calv[oa]s?|rapad[oa]s?|pelad[oa]s?", "carecas?|calv[oa]s?|raspad[oa]s?", "bald|shaved head|hairless"], "ask"],
  ["traits:wrinkles", ["arrugas?|arrugad[oa]", "rugas?|enrugad[oa]", "wrinkles?|wrinkled"]],
  ["traits:scar-on-face", ["cicatri(?:z|ces)|quemadura", "cicatri(?:z|zes)|queimadura", "scars?|scarred|burn mark"], "ask"],
  ["traits:face-paint", ["maquillaje|maquillad[oa]|(?:cara |rostro )?pintad[oa]|pintura(?: facial| en la cara)?", "maquiagem|maquiad[oa]|(?:rosto |cara )?pintad[oa]|pintura(?: facial| no rosto)?", "face ?paint|make ?up|painted face"], "ask"],
  ["traits:arrow-tattoos", ["(?:tatuajes? de )?flechas?", "(?:tatuage(?:m|ns) de )?(?:flechas?|setas?)", "arrows?(?: tattoos?)?"]],
  ["traits:forehead-tattoo", ["(?:tatuaje|ojo) en la frente|tercer ojo", "(?:tatuagem|olho) na testa|terceiro olho", "(?:forehead tattoo|tattoo on (?:the|his|her|their) forehead|third eye)"]],
  ["traits:tattoo+traits:arrow-tattoos+traits:forehead-tattoo", ["tatuajes?|tatuad[oa]", "tatuage(?:m|ns)|tatuad[oa]", "tattoos?|tattooed"], "ask"],
  ["traits:clouded-eyes", ["cieg[oa]s?|ojos nublados", "ceg[oa]s?|olhos turvos", "blind|cloud(?:y|ed) eyes"]],
  ["traits:glasses", ["gafas|lentes|anteojos|monoculo", "oculos|monoculo", "(?:eye)?glasses|spectacles|monocle"], "ask"],
  ["traits:wide-smile", ["sonrisa(?: enorme| grande)?|sonrie", "sorriso(?: enorme| grande)?|sorri", "(?:wide |big )?smile|smiling"]],
  // Clothes and body
  ["traits:headband", ["cinta en (?:la cabeza|el pelo)|diadema|bandana", "faixa na cabeca|bandana", "head ?band|bandana"]],
  ["traits:headdress", ["tocado", "adorno na cabeca|cocar", "headdress"]],
  ["traits:helmet", ["cascos?", "capacetes?", "helmet"]],
  ["traits:wide-hat+traits:headdress+traits:helmet", ["sombreros?|gorr[oa]s?|algo en la cabeza", "chapeus?|gorros?|algo na cabeca", "hats?|something on (?:the|his|her|their) head"]],
  ["traits:necklace", ["collar", "colar", "necklace"]],
  ["traits:pink-clothes", ["(?:ropa |vestid[oa] de )?ros(?:a|ado|ada)", "(?:roupa |vestid[oa] de )?rosa", "pink(?: clothes| outfit)?"]],
  ["traits:barefoot", ["descalz[oa]", "descalc[oa]", "bare ?foot|barefooted"]],
  ["traits:bare-chest", ["sin camis(?:a|eta)|torso desnudo", "sem camis(?:a|eta)|peito nu", "shirtless|bare chest(?:ed)?"]],
  ["traits:wheelchair", ["sill(?:a|on) de ruedas", "cadeira de rodas|cadeirante", "wheel ?chair"]],
  ["traits:metal-arm+traits:metal-leg", ["(?:brazo|pierna|protesis|partes?)(?: de)? metal(?:ica)?|protesis", "(?:braco|perna|protese|partes?)(?: de)? metal(?:ica)?|protese", "metal (?:arm|leg|limbs?)|prosthetic"]],
  ["traits:muscular", ["musculos[oa]|musculos|fuerte", "musculos[oa]|musculos|forte", "muscular|muscles|strong"]],
  ["traits:heavy-build", ["gord[oa]|gordit[oa]|corpulent[oa]|robust[oa]", "gord[oa]|gordinh[oa]|corpulent[oa]|robust[oa]", "fat|chubby|heavy|overweight|stocky"]],
  ["traits:very-tall", ["(?:muy )?alt[oa]", "(?:muito )?alt[oa]", "(?:very )?tall"]],
  ["traits:very-large", ["enorme|gigante|(?:muy )?grandes?", "enorme|gigante|(?:muito )?grandes?", "huge|giant|(?:very )?large|(?:very )?big"]],
  ["traits:wings", ["alas", "asas", "wings?"]],
  ["traits:feathers", ["plumas", "penas", "feathers?"]],
  ["traits:fur", ["pelaje|pelud[oa]", "pelagem|pelud[oa]", "fur|furry"]],
  ["traits:horns", ["cuernos?", "chifres?", "horns?"]],
  ["traits:six-legs+traits:many-legs", ["(?:muchas|seis|mas de cuatro) patas", "(?:muitas|seis|mais de quatro) patas", "(?:many|six|more than four) legs"]],
  // Abilities
  ["abilities:fan-fighting", ["abanicos?", "leques?", "fans"]],
  ["abilities:swordsmanship", ["espadas?|espadachin", "espadas?|espadachim", "swords?|sword ?fight(?:er|ing)?|swords(?:man|woman|manship)"], "ask"],
  ["abilities:knife-throwing+abilities:knife-fighting", ["cuchill[oa]s?|dagas?|punales?", "facas?|adagas?", "kni(?:fe|ves)|daggers?"]],
  ["abilities:boomerang", ["bumerang|boomerang", "bumerangue|boomerang", "boomerang"]],
  ["abilities:whip-fighting", ["latigos?", "chicotes?", "whips?"]],
  ["abilities:archery+roles:archer", ["arquer[oa]|arcos?", "arqueir[oa]|arcos?", "archers?|archery|bow"]],
  ["abilities:swordsmanship+abilities:knife-throwing+abilities:knife-fighting+abilities:boomerang+abilities:fan-fighting+abilities:archery+abilities:whip-fighting", ["armas?", "armas?", "weapons?"], "ask"],
  ["abilities:metalbending", ["(?:(?:maestr[oa]|control|domina|controla|dobla)(?: del?)?(?: el)? )?metal(?: control)?", "(?:(?:dobrador[a]?|dobra|domina|controla)(?: de| do)?(?: o)? )?metal", "metal ?(?:benders?|bending)|bend metal"]],
  ["abilities:bloodbending", ["(?:(?:maestr[oa]|control|domina|controla)(?: de)?(?: la)? )?sangre(?: control)?", "(?:(?:dobrador[a]?|dobra|domina|controla)(?: de)?(?: o)? )?sangue", "blood ?(?:benders?|bending)|bend blood"]],
  ["abilities:lightning", ["rayos?|relampagos?", "raios?|relampagos?", "lightning"]],
  ["abilities:combustion", ["explosion(?:es)?|explota|combustion", "explos(?:ao|oes)|explode|combustao", "explosions?|explode|combustion"]],
  ["abilities:airbending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|mueve)(?: del?)?(?: el)? )?aire(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| do)?(?: o)? )ar", "air ?(?:benders?|bending)|(?:bends?|controls?|uses?) air|air"], "ask"],
  ["abilities:waterbending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|mueve)(?: del?)?(?: el)? )?agua(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| da)?(?: a)? )?agua", "water ?(?:benders?|bending)|(?:bends?|controls?|uses?) water|water"], "ask"],
  ["abilities:earthbending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|mueve)(?: de)?(?: la)? )?tierra(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| da)?(?: a)? )?terra", "earth ?(?:benders?|bending)|(?:bends?|controls?|uses?) (?:earth|rocks?)|earth"], "ask"],
  ["abilities:firebending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|lanza)(?: del?)?(?: el)? )?fuego(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| do)?(?: o)? )?fogo", "fire ?(?:benders?|bending)|(?:bends?|controls?|uses?) fire|fire"], "ask"],
  ["abilities:airbending+abilities:waterbending+abilities:earthbending+abilities:firebending", ["(?:maestr[oa]s?|domina|controla|dominar|controlar)(?: de| del)?(?: un| algun| los)? elementos?|elementos?|poderes?|bender", "dobrador[a]?(?: de)?(?: um| algum)?(?: elementos?)?|dobra(?: um| algum)?(?: elementos?)?|(?:domina|controla)(?: um| algum)? elementos?|elementos?|poderes?", "benders?|bending|bends?(?: (?:an?|any|the))?(?: elements?)?|elements?|powers?"], "ask"],
  ["abilities:healing+roles:healer", ["curander[oa]|sanador[a]?|cura|curar|sana|sanar|medic[oa]", "curandeir[oa]|curador[a]?|cura|curar|medic[oa]", "healers?|heals?|healing|doctor"], "ask"],
  ["abilities:flight+traits:wings", ["vuela|volar", "voa|voar", "fly|flies|flying|flight"]],
  ["abilities:chi-blocking", ["chi|bloquea(?:r)?(?: el)? chi", "chi|bloqueia(?:r)?(?: o)? chi", "chi(?: ?block\\w*)?"]],
  ["abilities:acrobatics", ["acrobacias?|acrobata", "acrobacias?|acrobata", "acrobatics?|acrobat"]],
  ["abilities:shape-changing+traits:changing-face+abilities:face-stealing", ["(?:cambia|cambiar)(?: de)? (?:forma|cara|rostro)|roba (?:caras|rostros)", "(?:muda|mudar)(?: de)? (?:forma|rosto|cara)|rouba rostos", "(?:shape ?shift\\w*|change shape|changes? (?:its |his |her )?face|steals? faces?)"]],
  ["abilities:paralyzing-tongue", ["lengua|paraliza", "lingua|paralisa", "tongue|paralyzes?"]],
  // Roles
  ["roles:avatar", ["avatar", "avatar", "avatar"], "ask"],
  ["roles:monk", ["monj[ea]s?", "monges?|monja", "monks?|nun"]],
  ["roles:royal+roles:ruler", ["reyes|rey|reina|principes?|princesas?|realeza|gobernantes?|gobierna|monarca|senor del fuego", "reis|rei|rainha|principes?|princesas?|realeza|governantes?|governa|monarca|senhor do fogo", "kings?|queens?|princes?|princess(?:es)?|royal(?:ty|s)?|rulers?|rules|fire lord|monarch"], "ask"],
  ["roles:leader+roles:ruler", ["lider(?:es|esa)?|jef[ea]s?|lidera|manda", "lideres|lider|chefes?|lidera|manda", "leaders?|chief|leads|boss"]],
  ["roles:noble", ["nobles?|aristocrata|ric[oa]", "nobres?|aristocrata|ric[oa]", "nobles?|nobility|aristocrat|rich"]],
  ["roles:teacher", ["profesor[a]?|maestr[oa]s?|ensena|mentor[a]?", "professor[a]?|mestres?|ensina|mentor[a]?", "teachers?|teach|teaches|masters?|mentor"]],
  ["roles:soldier+roles:general+roles:admiral", ["soldad[oa]s?|militar(?:es)?|ejercito|almirante", "soldad[oa]s?|militar(?:es)?|exercito|almirante", "soldiers?|military|army|admiral"]],
  ["roles:warrior+roles:fighter", ["guerrer[oa]s?|luchador[a]?|combatiente|lucha|pelea", "guerreir[oa]s?|lutador[a]?|combatente|luta", "warriors?|fighters?|fights?"]],
  ["roles:animal-companion", ["mascotas?|animal de compania", "mascotes?|animal de estimacao|bicho de estimacao", "pets?|animal companion"]],
  ["roles:performer", ["artistas?|actua|music[oa]|circo", "artistas?|music[oa]|circo", "performers?|musician|circus|artist"]],
  ["roles:merchant", ["comerciantes?|vendedor[a]?|vende", "comerciantes?|vendedor[a]?|vende", "merchants?|sells?|seller|vendor"]],
  ["roles:bounty-hunter+roles:assassin", ["cazarrecompensas|asesin[oa]", "cacador[a]? de recompensas|assassin[oa]", "bounty hunter|assassin|hitman"]],
  ["roles:scholar+roles:inventor+roles:student", ["erudit[oa]|academic[oa]|inventor[a]?|estudia(?:nte)?|cientific[oa]", "erudit[oa]|academic[oa]|inventor[a]?|estuda(?:nte)?|cientista", "scholar|academic|inventor|student|scientist"]],
  ["roles:tea-maker", ["(?:hace|prepara|sirve|vende) te|tetera", "cha", "tea"]],
  ["roles:fortune-teller", ["adivin[oa]|futuro", "adivinh[oa]|vidente|futuro", "fortune ?teller|future"]],
  ["roles:guardian", ["guardian[a]?|protector[a]?", "guardi(?:ao|a)|protetor[a]?", "guardian|protector"]],
  ["roles:messenger", ["mensajer[oa]", "mensageir[oa]", "messenger"]],
  ["roles:refugee", ["refugiad[oa]", "refugiad[oa]", "refugee"]],
  ["roles:fugitive", ["fugitiv[oa]|pres[oa]|prisioner[oa]", "fugitiv[oa]|pres[oa]|prisioneir[oa]", "fugitive|prisoner"]],
  ["roles:swordsmith", ["herrer[oa]", "ferreir[oa]", "(?:black|sword)smith"]],
  ["roles:nomad", ["nomada|viajer[oa]", "nomade|viajante", "nomad|traveller|traveler"]],
  ["roles:official+roles:assistant+roles:sentry", ["funcionari[oa]|asistente|guardia", "funcionari[oa]|assistente|sentinela", "official|assistant|guard|sentry"]],
  ["roles:guide", ["guia", "guia", "guide"]],
  // Age before kind: "persona mayor" is about age.
  ["ageGroup:adult+ageGroup:elder", ["mayor de edad", "maior de idade", "grown ?up|over (?:18|eighteen)|older than (?:18|eighteen)"]],
  ["ageGroup:child+ageGroup:teen", ["jovenes|joven|menor(?: de edad)?", "jovens|jovem|menor(?: de idade)?", "young|minor|under (?:18|eighteen)|younger than (?:18|eighteen)"]],
  ["ageGroup:teen", ["adolescentes?", "adolescentes?", "teens?|teen ?agers?|adolescent"], "ask"],
  ["ageGroup:elder", ["(?:persona |muy )?mayor|viej[oa]s?|ancian[oa]s?|abuel[oa]", "(?:pessoa )?idos[oa]s?|velh[oa]s?|anci(?:ao|a)|avos?", "old|elders?|elderly(?: person)?|grand(?:ma|pa|mother|father)"], "ask"],
  ["ageGroup:adult", ["(?:persona )?adult[oa]s?", "(?:pessoa )?adult[oa]s?", "adults?"], "ask"],
  ["ageGroup:child", ["infancia|infantil|menos de (?:13|trece) anos", "criancas?", "kids?|child|children"], "ask"],
  ["gender:female", ["mujer(?:es)?|chicas?|muchachas?|nina|femenin[oa]|hembra|senora|dama", "mulher(?:es)?|meninas?|garotas?|mocas?|feminin[oa]|femea|senhora", "wom[ae]n|girls?|females?|lady|feminine"], "ask"],
  ["gender:male", ["hombres?|chicos?|muchachos?|nino|masculin[oa]|macho|varon|senor", "home(?:m|ns)|meninos?|garotos?|rapaz|masculin[oa]|macho|senhor", "m[ae]n|boys?|males?|guy|masculine"], "ask"],
  ["gender:other", ["no binari[oa]", "nao binari[oa]", "non ?binary"]],
  ["kind:human", ["human[oa]s?|seres? humanos?|personas?|gente", "human[oa]s?|seres? humanos?|pessoas?|gente", "humans?|person|people"], "ask"],
  ["kind:animal", ["animal(?:es)?|bestia|bicho", "anima(?:l|is)|besta|bicho", "animals?|beast"], "ask"],
  ["kind:spirit", ["espiritus?|fantasma", "espiritos?|fantasma", "spirits?|ghost"], "ask"],
];

const conceptFrom = ([code, [es, pt, en], ask]: Row): Concept => ({
  any: factsOf(code),
  terms: { es, pt, en },
  say: (ONLY_FOR_THE_RIVAL as Readonly<Record<string, Predicate>>)[code] ?? sayingOf(code as QuestionCode),
  ask: ask === "ask",
});

export const CONCEPTS: readonly Concept[] = ROWS.map(conceptFrom);

/** "Has hair" is what the hair noun means when nothing else uses it up. */
export const HAS_HAIR: Concept = conceptFrom(["hairPresent:yes", ["pelo|cabello|cabellera", "cabelos?", "hair"]]);

export const HAIR_NOUN: Readonly<Record<Language, string>> = {
  es: "pelo|cabello|cabellera",
  pt: "cabelos?",
  en: "hair(?:ed)?",
};
export const EYE_NOUN: Readonly<Record<Language, string>> = {
  es: "ojos?",
  pt: "olhos?",
  en: "eyes?|eyed",
};

/** How each language recognizes it. */
const COLORS: [value: Color, es: string, pt: string, en: string][] = [
  ["black", "negr[oa]s?|oscuros?", "pret[oa]s?|negr[oa]s?|escuros?", "black|dark"],
  ["brown", "marron(?:es)?|castan[oa]s?|cafes?", "castanh[oa]s?|marrom|marrons", "brown"],
  ["gray", "gris(?:es)?|canos[oa]|canas", "cinzas?|grisalhos?", "gr[ae]y"],
  ["white", "blanc[oa]s?", "branc[oa]s?", "white"],
  ["blond", "rubi[oa]s?", "loir[oa]s?", "blonde?|fair"],
  ["red", "pelirroj[oa]s?|roj[oa]s?", "ruiv[oa]s?|vermelh[oa]s?", "red(?:head)?|ginger"],
  ["blue", "azul(?:es)?|celestes?", "azu(?:l|is)", "blue"],
  ["gold", "dorad[oa]s?|amarill[oa]s?|ambar", "dourad[oa]s?|amarel[oa]s?|ambar", "gold(?:en)?|yellow|amber"],
  ["green", "verdes?", "verdes?", "green"],
];
/** Words that can only be about hair, whatever noun is near. */
export const HAIR_ONLY_COLOR = /^(?:pelirroj|rubi|loir|ruiv|blond|ginger|redhead|canos|canas|grisalh)/;

const HAIR_VALUES = ["black", "brown", "gray", "white", "blond", "red"];
const EYE_VALUES = ["blue", "brown", "gold", "gray", "green"];

export interface ColorTerm {
  readonly value: string;
  readonly terms: Readonly<Record<Language, string>>;
}
export const COLOR_TERMS: readonly ColorTerm[] = COLORS.map(([value, es, pt, en]) => ({
  value,
  terms: { es, pt, en },
}));

/** Only `COLOR_TERMS` recognizes it. */
const colorConcepts = (on: "hairColor" | "eyeColor", say: (color: Color) => Predicate, toAsk: readonly string[]) =>
  new Map<string, Concept>(
    COLORS.map(([value]) => [
      value,
      { any: [[on, value]], terms: { es: "", pt: "", en: "" }, say: say(value), ask: toAsk.includes(value) },
    ]),
  );

export const HAIR_COLORS = colorConcepts("hairColor", hairOf, HAIR_VALUES);
export const EYE_COLORS = colorConcepts("eyeColor", eyesOf, EYE_VALUES);

export const ALL_CONCEPTS: readonly Concept[] = [
  ...HAIR_COLORS.values(),
  ...EYE_COLORS.values(),
  HAS_HAIR,
  ...CONCEPTS,
];
