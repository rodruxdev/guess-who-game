import type { CharacterAttributes } from "../characters";
import type { Language } from "../shared";

export type Attribute = keyof CharacterAttributes;
export type Fact = readonly [attribute: Attribute, value: string];

/** Spanish and Portuguese: a whole predicate ("tiene barba"). English: its verb and the rest. */
export interface Predicate {
  readonly es: string;
  readonly pt: string;
  readonly en: readonly [verb: "is" | "has" | "can", rest: string];
}

export interface Concept {
  /** True for a character when any of these facts is. */
  readonly any: readonly Fact[];
  /** Patterns over `toWords` text: lowercase, no accents or punctuation. */
  readonly terms: Readonly<Record<Language, string>>;
  readonly say: Predicate;
  /** The scripted rival may ask about it: a player can tell from the picture or the show. */
  readonly ask: boolean;
}

type Row = [
  facts: string,
  terms: [es: string, pt: string, en: string],
  say: [es: string, pt: string, verb: Predicate["en"][0], rest: string],
  ask?: "ask",
];

/**
 * Order matters: a match uses up its words, so longer expressions go first
 * ("water tribe" before "water"). Hair and eye colors are matched apart, in
 * `understand.ts`, because the same word serves both.
 */
const ROWS: Row[] = [
  // Groups
  ["groups:southern-water-tribe", ["tribu (?:del )?agua (?:del )?sur|polo sur", "tribo da agua do sul|polo sul", "southern water tribe|water tribe (?:of|from|in) the south|south pole"], ["es de la Tribu Agua del Sur", "é da Tribo da Água do Sul", "is", "from the Southern Water Tribe"], "ask"],
  ["groups:northern-water-tribe", ["tribu (?:del )?agua (?:del )?norte|polo norte", "tribo da agua do norte|polo norte", "northern water tribe|water tribe (?:of|from|in) the north|north pole"], ["es de la Tribu Agua del Norte", "é da Tribo da Água do Norte", "is", "from the Northern Water Tribe"], "ask"],
  ["groups:foggy-swamp-tribe", ["pantano", "pantano", "swamp"], ["es de la tribu del pantano", "é da tribo do pântano", "is", "from the swamp tribe"]],
  ["groups:fire-nation-royal-family", ["familia real(?: de la nacion del fuego)?", "familia real(?: da nacao do fogo)?", "(?:fire nation )?royal family(?: of the fire nation)?"], ["es de la familia real de la Nación del Fuego", "é da família real da Nação do Fogo", "is", "from the Fire Nation royal family"], "ask"],
  ["groups:fire-nation-navy", ["marina", "marinha", "navy"], ["es de la marina de la Nación del Fuego", "é da marinha da Nação do Fogo", "is", "in the Fire Nation navy"]],
  ["groups:order-of-the-white-lotus", ["(?:orden del )?loto(?: blanco)?", "(?:ordem d[ao] )?lotus(?: branc[ao])?", "(?:order of the )?(?:white )?lotus"], ["es de la Orden del Loto Blanco", "é da Ordem do Lótus Branco", "is", "in the Order of the White Lotus"], "ask"],
  ["groups:team-avatar", ["(?:equipo|grupo)(?: del?)? avatar|(?:amig[oa]|companer[oa])s? del avatar", "(?:equipe|time|grupo|turma)(?: do)? avatar|amig[oa]s? do avatar", "team avatar|avatar s (?:team|group|friends?|gang)|gaang"], ["es del equipo Avatar", "é da equipe Avatar", "is", "in Team Avatar"], "ask"],
  ["groups:kyoshi-warriors", ["guerrer[oa]s?(?: de)? kyoshi", "guerreir[oa]s?(?: de)? kyoshi", "kyoshi warriors?"], ["es de las guerreras Kyoshi", "é das guerreiras Kyoshi", "is", "a Kyoshi warrior"]],
  ["groups:azulas-team", ["(?:equipo|grupo|amigas?) de azula", "(?:equipe|grupo|amigas?) d[ae] azula", "azula s (?:team|group|friends?)"], ["es del equipo de Azula", "é da equipe da Azula", "is", "in Azula's team"]],
  ["groups:beifong-family", ["(?:familia )?bei ?fong", "(?:familia )?bei ?fong", "bei ?fong(?: family)?"], ["es de la familia Beifong", "é da família Beifong", "is", "in the Beifong family"]],
  ["groups:dai-li", ["dai li", "dai li", "dai li"], ["es del Dai Li", "é do Dai Li", "is", "in the Dai Li"]],
  ["groups:freedom-fighters", ["(?:luchador|guerrer)\\w* (?:de|por) la libertad|guerriller[oa]s?", "(?:lutador|combatente|guerreir)\\w* (?:da|pela) liberdade", "freedom fighters?"], ["es de los luchadores por la libertad", "é dos lutadores da liberdade", "is", "a freedom fighter"], "ask"],
  ["groups:earth-rumble", ["earth rumble|torneos? de lucha", "earth rumble|torneios? de luta", "earth rumble|wrestler|wrestling"], ["compite en el Earth Rumble", "compete no Earth Rumble", "is", "in the Earth Rumble"]],
  // Homes
  ["home:fire-nation", ["nacion (?:del )?fuego", "nacao d[oe] fogo", "fire (?:nation|kingdom)"], ["es de la Nación del Fuego", "é da Nação do Fogo", "is", "from the Fire Nation"], "ask"],
  ["home:water-tribe", ["tribus? (?:del )?agua", "tribos? d[ae] agua", "water (?:tribes?|nation)"], ["es de la Tribu Agua", "é da Tribo da Água", "is", "from the Water Tribe"], "ask"],
  ["home:earth-kingdom", ["reino (?:de la |de )?tierra|ba sing se", "reino da terra|ba sing se", "earth (?:kingdom|nation)|ba sing se"], ["es del Reino Tierra", "é do Reino da Terra", "is", "from the Earth Kingdom"], "ask"],
  ["home:air-nomads", ["(?:nomadas?|templos?)(?: del)? aire", "(?:nomades?|templos?) do ar", "air (?:nomads?|temples?|nation)"], ["es de los Nómadas Aire", "é dos Nômades do Ar", "is", "from the Air Nomads"], "ask"],
  ["home:spirit-world", ["mundo (?:de los )?espiritus?|mundo espiritual", "mundo (?:dos )?espiritos?|mundo espiritual", "spirit world"], ["es del mundo de los espíritus", "é do mundo dos espíritos", "is", "from the spirit world"]],
  // Hair and face
  ["traits:long-beard", ["barba larga", "barba (?:longa|comprida)", "long beard"], ["tiene la barba larga", "tem barba comprida", "has", "a long beard"]],
  ["facialHair:yes", ["barbas?|bigotes?|barbud[oa]|perilla|(?:vello|pelo) facial", "barbas?|bigodes?|barbud[oa]|cavanhaque|pelos? (?:facia(?:l|is)|no rosto)", "beards?|bearded|mou?stache|goatee|facial hair"], ["tiene barba o bigote", "tem barba ou bigode", "has", "a beard or mustache"], "ask"],
  ["traits:sideburns", ["patillas", "costeletas", "sideburns"], ["tiene patillas", "tem costeletas", "has", "sideburns"]],
  ["traits:long-hair", ["(?:pelo|cabello) (?:es )?(?:muy )?largo|melena", "cabelos? (?:e )?(?:muito )?(?:longos?|compridos?)", "(?:very )?long hair(?:ed)?|hair (?:is )?long"], ["tiene el pelo largo", "tem cabelo comprido", "has", "long hair"], "ask"],
  ["traits:short-hair", ["(?:pelo|cabello) (?:es )?(?:muy )?corto", "cabelos? (?:e )?(?:muito )?curtos?", "(?:very )?short hair(?:ed)?|hair (?:is )?short"], ["tiene el pelo corto", "tem cabelo curto", "has", "short hair"], "ask"],
  ["traits:messy-hair", ["(?:pelo |cabello )?(?:despeinad[oa]|desordenado|alborotado)", "(?:cabelo )?(?:baguncado|despentead[oa])", "messy hair|messy"], ["tiene el pelo alborotado", "tem cabelo bagunçado", "has", "messy hair"]],
  ["traits:ponytail", ["coletas?|cola de caballo", "rabo de cavalo", "pony ?tail"], ["lleva coleta", "usa rabo de cavalo", "has", "a ponytail"]],
  ["traits:topknot", ["mono alto|mono(?: en la cabeza)?", "coque alto|coque", "top ?knot"], ["lleva un moño alto", "usa um coque alto", "has", "a topknot"]],
  ["traits:braids traits:long-braid", ["trenzas?", "trancas?", "braids?|braided"], ["lleva trenzas", "usa tranças", "has", "braided hair"]],
  ["traits:hair-buns", ["monos|monitos", "coques", "(?:hair )?buns?"], ["lleva moños", "usa coques", "has", "hair buns"]],
  ["traits:hair-loops", ["lazos (?:de|en el) pelo", "mechas presas", "hair loops?"], ["lleva mechones recogidos a los lados", "usa mechas presas dos lados", "has", "hair loops"]],
  ["hairPresent:no", ["calv[oa]s?|rapad[oa]s?|pelad[oa]s?", "carecas?|calv[oa]s?|raspad[oa]s?", "bald|shaved head|hairless"], ["es calvo o lleva la cabeza rapada", "é careca", "is", "bald"], "ask"],
  ["traits:wrinkles", ["arrugas?|arrugad[oa]", "rugas?|enrugad[oa]", "wrinkles?|wrinkled"], ["tiene arrugas", "tem rugas", "has", "wrinkles"]],
  ["traits:scar-on-face", ["cicatri(?:z|ces)|quemadura", "cicatri(?:z|zes)|queimadura", "scars?|scarred|burn mark"], ["tiene una cicatriz en la cara", "tem uma cicatriz no rosto", "has", "a scar on the face"], "ask"],
  ["traits:face-paint", ["maquillaje|maquillad[oa]|(?:cara |rostro )?pintad[oa]|pintura(?: facial| en la cara)?", "maquiagem|maquiad[oa]|(?:rosto |cara )?pintad[oa]|pintura(?: facial| no rosto)?", "face ?paint|make ?up|painted face"], ["lleva la cara pintada", "tem o rosto pintado", "has", "face paint"], "ask"],
  ["traits:arrow-tattoos", ["(?:tatuajes? de )?flechas?", "(?:tatuage(?:m|ns) de )?(?:flechas?|setas?)", "arrows?(?: tattoos?)?"], ["tiene tatuajes de flechas", "tem tatuagens de flechas", "has", "arrow tattoos"]],
  ["traits:forehead-tattoo", ["(?:tatuaje|ojo) en la frente|tercer ojo", "(?:tatuagem|olho) na testa|terceiro olho", "(?:forehead tattoo|tattoo on (?:the|his|her|their) forehead|third eye)"], ["tiene un tatuaje en la frente", "tem uma tatuagem na testa", "has", "a tattoo on the forehead"]],
  ["traits:tattoo traits:arrow-tattoos traits:forehead-tattoo", ["tatuajes?|tatuad[oa]", "tatuage(?:m|ns)|tatuad[oa]", "tattoos?|tattooed"], ["tiene algún tatuaje", "tem alguma tatuagem", "has", "a tattoo"], "ask"],
  ["traits:clouded-eyes", ["cieg[oa]s?|ojos nublados", "ceg[oa]s?|olhos turvos", "blind|cloud(?:y|ed) eyes"], ["tiene los ojos nublados", "tem os olhos turvos", "has", "clouded eyes"]],
  ["traits:glasses", ["gafas|lentes|anteojos|monoculo", "oculos|monoculo", "(?:eye)?glasses|spectacles|monocle"], ["lleva gafas", "usa óculos", "has", "glasses"], "ask"],
  ["traits:wide-smile", ["sonrisa(?: enorme| grande)?|sonrie", "sorriso(?: enorme| grande)?|sorri", "(?:wide |big )?smile|smiling"], ["tiene una gran sonrisa", "tem um grande sorriso", "has", "a wide smile"]],
  // Clothes and body
  ["traits:headband", ["cinta en (?:la cabeza|el pelo)|diadema|bandana", "faixa na cabeca|bandana", "head ?band|bandana"], ["lleva una cinta en la cabeza", "usa uma faixa na cabeça", "has", "a headband"]],
  ["traits:headdress", ["tocado", "adorno na cabeca|cocar", "headdress"], ["lleva un tocado", "usa um adorno na cabeça", "has", "a headdress"]],
  ["traits:helmet", ["cascos?", "capacetes?", "helmet"], ["lleva casco", "usa capacete", "has", "a helmet"]],
  ["traits:wide-hat traits:headdress traits:helmet", ["sombreros?|gorr[oa]s?|algo en la cabeza", "chapeus?|gorros?|algo na cabeca", "hats?|something on (?:the|his|her|their) head"], ["lleva algo en la cabeza", "usa algo na cabeça", "has", "something on the head"]],
  ["traits:necklace", ["collar", "colar", "necklace"], ["lleva un collar", "usa um colar", "has", "a necklace"]],
  ["traits:pink-clothes", ["(?:ropa |vestid[oa] de )?ros(?:a|ado|ada)", "(?:roupa |vestid[oa] de )?rosa", "pink(?: clothes| outfit)?"], ["viste de rosa", "usa roupa rosa", "has", "pink clothes"]],
  ["traits:barefoot", ["descalz[oa]", "descalc[oa]", "bare ?foot|barefooted"], ["va sin zapatos", "anda sem sapatos", "is", "barefoot"]],
  ["traits:bare-chest", ["sin camis(?:a|eta)|torso desnudo", "sem camis(?:a|eta)|peito nu", "shirtless|bare chest(?:ed)?"], ["va con el torso desnudo", "anda com o peito nu", "is", "bare-chested"]],
  ["traits:wheelchair", ["sill(?:a|on) de ruedas", "cadeira de rodas|cadeirante", "wheel ?chair"], ["va en silla de ruedas", "usa cadeira de rodas", "is", "in a wheelchair"]],
  ["traits:metal-arm traits:metal-leg", ["(?:brazo|pierna|protesis|partes?)(?: de)? metal(?:ica)?|protesis", "(?:braco|perna|protese|partes?)(?: de)? metal(?:ica)?|protese", "metal (?:arm|leg|limbs?)|prosthetic"], ["tiene un brazo o una pierna de metal", "tem um braço ou uma perna de metal", "has", "a metal limb"]],
  ["traits:muscular", ["musculos[oa]|musculos|fuerte", "musculos[oa]|musculos|forte", "muscular|muscles|strong"], ["tiene mucha musculatura", "tem muitos músculos", "is", "muscular"]],
  ["traits:heavy-build", ["gord[oa]|gordit[oa]|corpulent[oa]|robust[oa]", "gord[oa]|gordinh[oa]|corpulent[oa]|robust[oa]", "fat|chubby|heavy|overweight|stocky"], ["es de complexión grande", "tem o corpo robusto", "has", "a heavy build"]],
  ["traits:very-tall", ["(?:muy )?alt[oa]", "(?:muito )?alt[oa]", "(?:very )?tall"], ["es de gran altura", "tem uma altura enorme", "is", "very tall"]],
  ["traits:very-large", ["enorme|gigante|(?:muy )?grandes?", "enorme|gigante|(?:muito )?grandes?", "huge|giant|(?:very )?large|(?:very )?big"], ["es de tamaño enorme", "tem um tamanho enorme", "is", "very large"]],
  ["traits:wings", ["alas", "asas", "wings?"], ["tiene alas", "tem asas", "has", "wings"]],
  ["traits:feathers", ["plumas", "penas", "feathers?"], ["tiene plumas", "tem penas", "has", "feathers"]],
  ["traits:fur", ["pelaje|pelud[oa]", "pelagem|pelud[oa]", "fur|furry"], ["tiene pelaje", "tem pelagem", "has", "fur"]],
  ["traits:horns", ["cuernos?", "chifres?", "horns?"], ["tiene cuernos", "tem chifres", "has", "horns"]],
  ["traits:six-legs traits:many-legs", ["(?:muchas|seis|mas de cuatro) patas", "(?:muitas|seis|mais de quatro) patas", "(?:many|six|more than four) legs"], ["tiene más de cuatro patas", "tem mais de quatro patas", "has", "more than four legs"]],
  // Abilities
  ["abilities:fan-fighting", ["abanicos?", "leques?", "fans"], ["pelea con abanicos", "luta com leques", "can", "fight with fans"]],
  ["abilities:swordsmanship", ["espadas?|espadachin", "espadas?|espadachim", "swords?|sword ?fight(?:er|ing)?|swords(?:man|woman|manship)"], ["pelea con espada", "luta com espada", "can", "fight with a sword"], "ask"],
  ["abilities:knife-throwing abilities:knife-fighting", ["cuchill[oa]s?|dagas?|punales?", "facas?|adagas?", "kni(?:fe|ves)|daggers?"], ["pelea con cuchillos", "luta com facas", "can", "fight with knives"]],
  ["abilities:boomerang", ["bumerang|boomerang", "bumerangue|boomerang", "boomerang"], ["pelea con bumerán", "luta com bumerangue", "can", "fight with a boomerang"]],
  ["abilities:whip-fighting", ["latigos?", "chicotes?", "whips?"], ["pelea con látigo", "luta com chicote", "can", "fight with a whip"]],
  ["abilities:archery roles:archer", ["arquer[oa]|arcos?", "arqueir[oa]|arcos?", "archers?|archery|bow"], ["usa el arco", "usa o arco", "can", "use a bow"]],
  ["abilities:swordsmanship abilities:knife-throwing abilities:knife-fighting abilities:boomerang abilities:fan-fighting abilities:archery abilities:whip-fighting", ["armas?", "armas?", "weapons?"], ["usa armas", "usa armas", "can", "use weapons"], "ask"],
  ["abilities:metalbending", ["(?:(?:maestr[oa]|control|domina|controla|dobla)(?: del?)?(?: el)? )?metal(?: control)?", "(?:(?:dobrador[a]?|dobra|domina|controla)(?: de| do)?(?: o)? )?metal", "metal ?(?:benders?|bending)|bend metal"], ["controla el metal", "controla o metal", "can", "bend metal"]],
  ["abilities:bloodbending", ["(?:(?:maestr[oa]|control|domina|controla)(?: de)?(?: la)? )?sangre(?: control)?", "(?:(?:dobrador[a]?|dobra|domina|controla)(?: de)?(?: o)? )?sangue", "blood ?(?:benders?|bending)|bend blood"], ["controla la sangre", "controla o sangue", "can", "bend blood"]],
  ["abilities:lightning", ["rayos?|relampagos?", "raios?|relampagos?", "lightning"], ["lanza rayos", "lança raios", "can", "use lightning"]],
  ["abilities:combustion", ["explosion(?:es)?|explota|combustion", "explos(?:ao|oes)|explode|combustao", "explosions?|explode|combustion"], ["provoca explosiones", "provoca explosões", "can", "cause explosions"]],
  ["abilities:airbending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|mueve)(?: del?)?(?: el)? )?aire(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| do)?(?: o)? )ar", "air ?(?:benders?|bending)|(?:bends?|controls?|uses?) air|air"], ["domina el aire", "domina o ar", "can", "bend air"], "ask"],
  ["abilities:waterbending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|mueve)(?: del?)?(?: el)? )?agua(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| da)?(?: a)? )?agua", "water ?(?:benders?|bending)|(?:bends?|controls?|uses?) water|water"], ["domina el agua", "domina a água", "can", "bend water"], "ask"],
  ["abilities:earthbending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|mueve)(?: de)?(?: la)? )?tierra(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| da)?(?: a)? )?terra", "earth ?(?:benders?|bending)|(?:bends?|controls?|uses?) (?:earth|rocks?)|earth"], ["domina la tierra", "domina a terra", "can", "bend earth"], "ask"],
  ["abilities:firebending", ["(?:(?:maestr[oa]s?|control|domina|controla|dominar|controlar|usa|lanza)(?: del?)?(?: el)? )?fuego(?: control)?", "(?:(?:dobrador[a]?|dominador[a]?|dobra|domina|controla|dobrar|dominar|controlar|usa)(?: de| do)?(?: o)? )?fogo", "fire ?(?:benders?|bending)|(?:bends?|controls?|uses?) fire|fire"], ["domina el fuego", "domina o fogo", "can", "bend fire"], "ask"],
  ["abilities:airbending abilities:waterbending abilities:earthbending abilities:firebending", ["(?:maestr[oa]s?|domina|controla|dominar|controlar)(?: de| del)?(?: un| algun| los)? elementos?|elementos?|poderes?|bender", "dobrador[a]?(?: de)?(?: um| algum)?(?: elementos?)?|dobra(?: um| algum)?(?: elementos?)?|(?:domina|controla)(?: um| algum)? elementos?|elementos?|poderes?", "benders?|bending|bends?(?: (?:an?|any|the))?(?: elements?)?|elements?|powers?"], ["domina algún elemento", "domina algum elemento", "can", "bend an element"], "ask"],
  ["abilities:healing roles:healer", ["curander[oa]|sanador[a]?|cura|curar|sana|sanar|medic[oa]", "curandeir[oa]|curador[a]?|cura|curar|medic[oa]", "healers?|heals?|healing|doctor"], ["sabe curar", "sabe curar", "can", "heal others"], "ask"],
  ["abilities:flight traits:wings", ["vuela|volar", "voa|voar", "fly|flies|flying|flight"], ["puede volar por su cuenta", "consegue voar", "can", "fly"]],
  ["abilities:chi-blocking", ["chi|bloquea(?:r)?(?: el)? chi", "chi|bloqueia(?:r)?(?: o)? chi", "chi(?: ?block\\w*)?"], ["bloquea el chi", "bloqueia o chi", "can", "block chi"]],
  ["abilities:acrobatics", ["acrobacias?|acrobata", "acrobacias?|acrobata", "acrobatics?|acrobat"], ["hace acrobacias", "faz acrobacias", "can", "do acrobatics"]],
  ["abilities:shape-changing traits:changing-face abilities:face-stealing", ["(?:cambia|cambiar)(?: de)? (?:forma|cara|rostro)|roba (?:caras|rostros)", "(?:muda|mudar)(?: de)? (?:forma|rosto|cara)|rouba rostos", "(?:shape ?shift\\w*|change shape|changes? (?:its |his |her )?face|steals? faces?)"], ["puede cambiar de forma o de cara", "consegue mudar de forma ou de rosto", "can", "change shape or face"]],
  ["abilities:paralyzing-tongue", ["lengua|paraliza", "lingua|paralisa", "tongue|paralyzes?"], ["paraliza con la lengua", "paralisa com a língua", "can", "paralyze with the tongue"]],
  // Roles
  ["roles:avatar", ["avatar", "avatar", "avatar"], ["es Avatar", "é Avatar", "is", "an Avatar"], "ask"],
  ["roles:monk", ["monj[ea]s?", "monges?|monja", "monks?|nun"], ["pertenece a los monjes", "pertence aos monges", "is", "a monk"]],
  ["roles:royal roles:ruler", ["reyes|rey|reina|principes?|princesas?|realeza|gobernantes?|gobierna|monarca|senor del fuego", "reis|rei|rainha|principes?|princesas?|realeza|governantes?|governa|monarca|senhor do fogo", "kings?|queens?|princes?|princess(?:es)?|royal(?:ty|s)?|rulers?|rules|fire lord|monarch"], ["es de la realeza o gobierna", "é da realeza ou governa", "is", "royalty or a ruler"], "ask"],
  ["roles:leader roles:ruler", ["lider(?:es|esa)?|jef[ea]s?|lidera|manda", "lideres|lider|chefes?|lidera|manda", "leaders?|chief|leads|boss"], ["lidera a su gente", "lidera o seu povo", "is", "a leader"]],
  ["roles:noble", ["nobles?|aristocrata|ric[oa]", "nobres?|aristocrata|ric[oa]", "nobles?|nobility|aristocrat|rich"], ["es de la nobleza", "é da nobreza", "is", "from the nobility"]],
  ["roles:teacher", ["profesor[a]?|maestr[oa]s?|ensena|mentor[a]?", "professor[a]?|mestres?|ensina|mentor[a]?", "teachers?|teach|teaches|masters?|mentor"], ["da clases", "dá aulas", "is", "a teacher"]],
  ["roles:soldier roles:general roles:admiral", ["soldad[oa]s?|militar(?:es)?|ejercito|almirante", "soldad[oa]s?|militar(?:es)?|exercito|almirante", "soldiers?|military|army|admiral"], ["tiene un cargo militar", "tem um cargo militar", "is", "in the military"]],
  ["roles:warrior roles:fighter", ["guerrer[oa]s?|luchador[a]?|combatiente|lucha|pelea", "guerreir[oa]s?|lutador[a]?|combatente|luta", "warriors?|fighters?|fights?"], ["es guerrero o guerrera", "é guerreiro ou guerreira", "is", "a fighter"]],
  ["roles:animal-companion", ["mascotas?|animal de compania", "mascotes?|animal de estimacao|bicho de estimacao", "pets?|animal companion"], ["es un animal de compañía", "é um animal de estimação", "is", "an animal companion"]],
  ["roles:performer", ["artistas?|actua|music[oa]|circo", "artistas?|music[oa]|circo", "performers?|musician|circus|artist"], ["es artista", "é artista", "is", "a performer"]],
  ["roles:merchant", ["comerciantes?|vendedor[a]?|vende", "comerciantes?|vendedor[a]?|vende", "merchants?|sells?|seller|vendor"], ["vende cosas", "vende coisas", "is", "a seller"]],
  ["roles:bounty-hunter roles:assassin", ["cazarrecompensas|asesin[oa]", "cacador[a]? de recompensas|assassin[oa]", "bounty hunter|assassin|hitman"], ["trabaja como cazarrecompensas o asesino", "trabalha como caçador de recompensas ou assassino", "is", "a bounty hunter or assassin"]],
  ["roles:scholar roles:inventor roles:student", ["erudit[oa]|academic[oa]|inventor[a]?|estudia(?:nte)?|cientific[oa]", "erudit[oa]|academic[oa]|inventor[a]?|estuda(?:nte)?|cientista", "scholar|academic|inventor|student|scientist"], ["se dedica al estudio o a inventar", "se dedica ao estudo ou a inventar", "is", "a scholar, student or inventor"]],
  ["roles:tea-maker", ["(?:hace|prepara|sirve|vende) te|tetera", "cha", "tea"], ["prepara té", "prepara chá", "is", "a tea maker"]],
  ["roles:fortune-teller", ["adivin[oa]|futuro", "adivinh[oa]|vidente|futuro", "fortune ?teller|future"], ["predice el futuro", "prevê o futuro", "is", "a fortune teller"]],
  ["roles:guardian", ["guardian[a]?|protector[a]?", "guardi(?:ao|a)|protetor[a]?", "guardian|protector"], ["protege un lugar", "protege um lugar", "is", "a guardian"]],
  ["roles:messenger", ["mensajer[oa]", "mensageir[oa]", "messenger"], ["lleva mensajes", "leva mensagens", "is", "a messenger"]],
  ["roles:refugee", ["refugiad[oa]", "refugiad[oa]", "refugee"], ["tuvo que huir de su hogar", "teve que fugir do seu lar", "is", "a refugee"]],
  ["roles:fugitive", ["fugitiv[oa]|pres[oa]|prisioner[oa]", "fugitiv[oa]|pres[oa]|prisioneir[oa]", "fugitive|prisoner"], ["escapó de prisión", "fugiu da prisão", "is", "a fugitive"]],
  ["roles:swordsmith", ["herrer[oa]", "ferreir[oa]", "(?:black|sword)smith"], ["fabrica espadas", "fabrica espadas", "is", "a swordsmith"]],
  ["roles:nomad", ["nomada|viajer[oa]", "nomade|viajante", "nomad|traveller|traveler"], ["viaja sin hogar fijo", "viaja sem lar fixo", "is", "a nomad"]],
  ["roles:official roles:assistant roles:sentry", ["funcionari[oa]|asistente|guardia", "funcionari[oa]|assistente|sentinela", "official|assistant|guard|sentry"], ["trabaja para el gobierno o de asistente", "trabalha para o governo ou como assistente", "is", "an official or assistant"]],
  ["roles:guide", ["guia", "guia", "guide"], ["trabaja como guía", "trabalha como guia", "is", "a guide"]],
  // Age before kind: "persona mayor" is about age.
  ["ageGroup:adult ageGroup:elder", ["mayor de edad", "maior de idade", "grown ?up|over (?:18|eighteen)|older than (?:18|eighteen)"], ["es mayor de edad", "é maior de idade", "is", "grown up"]],
  ["ageGroup:child ageGroup:teen", ["jovenes|joven|menor(?: de edad)?", "jovens|jovem|menor(?: de idade)?", "young|minor|under (?:18|eighteen)|younger than (?:18|eighteen)"], ["es joven", "é jovem", "is", "young"]],
  ["ageGroup:teen", ["adolescentes?", "adolescentes?", "teens?|teen ?agers?|adolescent"], ["es adolescente", "é adolescente", "is", "a teenager"], "ask"],
  ["ageGroup:elder", ["(?:persona |muy )?mayor|viej[oa]s?|ancian[oa]s?|abuel[oa]", "(?:pessoa )?idos[oa]s?|velh[oa]s?|anci(?:ao|a)|avos?", "old|elders?|elderly(?: person)?|grand(?:ma|pa|mother|father)"], ["es una persona mayor", "é uma pessoa idosa", "is", "an elderly person"], "ask"],
  ["ageGroup:adult", ["(?:persona )?adult[oa]s?", "(?:pessoa )?adult[oa]s?", "adults?"], ["es una persona adulta", "é uma pessoa adulta", "is", "an adult"], "ask"],
  ["ageGroup:child", ["infancia|infantil", "criancas?", "kids?|child|children"], ["está en la infancia", "é criança", "is", "a child"], "ask"],
  ["gender:female", ["mujer(?:es)?|chicas?|muchachas?|nina|femenin[oa]|hembra|senora|dama", "mulher(?:es)?|meninas?|garotas?|mocas?|feminin[oa]|femea|senhora", "wom[ae]n|girls?|females?|lady|feminine"], ["es de género femenino", "é do gênero feminino", "is", "female"], "ask"],
  ["gender:male", ["hombres?|chicos?|muchachos?|nino|masculin[oa]|macho|varon|senor", "home(?:m|ns)|meninos?|garotos?|rapaz|masculin[oa]|macho|senhor", "m[ae]n|boys?|males?|guy|masculine"], ["es de género masculino", "é do gênero masculino", "is", "male"], "ask"],
  ["gender:other", ["no binari[oa]", "nao binari[oa]", "non ?binary"], ["es de otro género", "é de outro gênero", "is", "of another gender"]],
  ["kind:human", ["human[oa]s?|seres? humanos?|personas?|gente", "human[oa]s?|seres? humanos?|pessoas?|gente", "humans?|person|people"], ["es humano o humana", "é um ser humano", "is", "human"], "ask"],
  ["kind:animal", ["animal(?:es)?|bestia|bicho", "anima(?:l|is)|besta|bicho", "animals?|beast"], ["es un animal", "é um animal", "is", "an animal"], "ask"],
  ["kind:spirit", ["espiritus?|fantasma", "espiritos?|fantasma", "spirits?|ghost"], ["es un espíritu", "é um espírito", "is", "a spirit"], "ask"],
];

const conceptFrom = ([facts, [es, pt, en], [sayEs, sayPt, verb, rest], ask]: Row): Concept => ({
  any: facts.split(" ").map((fact) => fact.split(":") as [Attribute, string]),
  terms: { es, pt, en },
  say: { es: sayEs, pt: sayPt, en: [verb, rest] },
  ask: ask === "ask",
});

export const CONCEPTS: readonly Concept[] = ROWS.map(conceptFrom);

/** "Has hair" is what the hair noun means when nothing else uses it up. */
export const HAS_HAIR: Concept = conceptFrom([
  "hairPresent:yes",
  ["pelo|cabello|cabellera", "cabelos?", "hair"],
  ["tiene pelo en la cabeza", "tem cabelo", "has", "hair"],
]);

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

type ColorRow = [value: string, es: [string, string], pt: [string, string], en: [string, string]];
/** Each language: how it's recognized and how it's said. */
const COLORS: ColorRow[] = [
  ["black", ["negr[oa]s?|oscuros?", "negro"], ["pret[oa]s?|negr[oa]s?|escuros?", "preto"], ["black|dark", "black"]],
  ["brown", ["marron(?:es)?|castan[oa]s?|cafes?", "castaño"], ["castanh[oa]s?|marrom|marrons", "castanho"], ["brown", "brown"]],
  ["gray", ["gris(?:es)?|canos[oa]|canas", "gris"], ["cinzas?|grisalhos?", "cinza"], ["gr[ae]y", "gray"]],
  ["white", ["blanc[oa]s?", "blanco"], ["branc[oa]s?", "branco"], ["white", "white"]],
  ["blond", ["rubi[oa]s?", "rubio"], ["loir[oa]s?", "loiro"], ["blonde?|fair", "blond"]],
  ["red", ["pelirroj[oa]s?|roj[oa]s?", "rojo"], ["ruiv[oa]s?|vermelh[oa]s?", "ruivo"], ["red(?:head)?|ginger", "red"]],
  ["blue", ["azul(?:es)?|celestes?", "azul"], ["azu(?:l|is)", "azul"], ["blue", "blue"]],
  ["gold", ["dorad[oa]s?|amarill[oa]s?|ambar", "dorado"], ["dourad[oa]s?|amarel[oa]s?|ambar", "dourado"], ["gold(?:en)?|yellow|amber", "gold"]],
  ["green", ["verdes?", "verde"], ["verdes?", "verde"], ["green", "green"]],
];
/** Words that can only be about hair, whatever noun is near. */
export const HAIR_ONLY_COLOR = /^(?:pelirroj|rubi|loir|ruiv|blond|ginger|redhead|canos|canas|grisalh)/;

const HAIR_VALUES = ["black", "brown", "gray", "white", "blond", "red"];
const EYE_VALUES = ["blue", "brown", "gold", "gray", "green"];
const EYE_PLURAL: Record<Language, (word: string) => string> = {
  es: (word) => ({ azul: "azules", gris: "grises" })[word] ?? `${word}s`,
  pt: (word) => ({ azul: "azuis" })[word] ?? `${word}s`,
  en: (word) => word,
};

export interface ColorTerm {
  readonly value: string;
  readonly terms: Readonly<Record<Language, string>>;
}
export const COLOR_TERMS: readonly ColorTerm[] = COLORS.map(([value, es, pt, en]) => ({
  value,
  terms: { es: es[0], pt: pt[0], en: en[0] },
}));

function colorConcept(on: "hairColor" | "eyeColor", [value, [, es], [, pt], [, en]]: ColorRow): Concept {
  const isHair = on === "hairColor";
  return {
    any: [[on, value]],
    terms: { es: "", pt: "", en: "" },
    say: {
      es: isHair ? `tiene el pelo ${es}` : `tiene los ojos ${EYE_PLURAL.es(es)}`,
      pt: isHair ? `tem cabelo ${pt}` : `tem olhos ${EYE_PLURAL.pt(pt)}`,
      en: ["has", isHair ? `${en} hair` : `${en} eyes`],
    },
    ask: isHair ? HAIR_VALUES.includes(value) : EYE_VALUES.includes(value),
  };
}

export const HAIR_COLORS = new Map(COLORS.map((row) => [row[0], colorConcept("hairColor", row)]));
export const EYE_COLORS = new Map(COLORS.map((row) => [row[0], colorConcept("eyeColor", row)]));

export const ALL_CONCEPTS: readonly Concept[] = [
  ...HAIR_COLORS.values(),
  ...EYE_COLORS.values(),
  HAS_HAIR,
  ...CONCEPTS,
];
