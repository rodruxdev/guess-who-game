import { RESUME_HOURS } from "@whox-that/core/game";
import {
  ADULT_AGE,
  AI_COUNT_DAYS,
  DAILY_AI_GAMES,
  EMAIL_DAYS,
  GUEST_AI_GAMES,
  GUEST_COUNT_DAYS,
  GUEST_DAYS,
  LIMIT_MINUTES,
  LINK_MINUTES,
  OPENAI_DAYS,
  REPORT_DAYS,
  ROOM_MINUTES,
  SESSION_DAYS,
} from "../../numbers";
import type { Texts } from "./types";

const COLUMNS = ["Qué", "Para qué", "Hasta cuándo"] as const;
const WITH_ACCOUNT = "Hasta que borres la cuenta.";

export const es: Texts = {
  draft: "Este texto es un borrador. Todavía no lo revisó ningún abogado.",
  lastChange: "Último cambio:",
  toGame: "Ir al juego",
  languages: "Idioma",
  contact: { title: "Contacto", write: "Escríbenos a:", nobody: "Todavía no hay una dirección de contacto." },
  privacy: {
    title: "Privacidad",
    lead: "Qué sabe este juego de ti, para qué y por cuánto tiempo. Este juego lo hace una sola persona, como proyecto personal.",
    sections: [
      {
        title: "En pocas palabras",
        blocks: [
          [
            "Puedes jugar sin una cuenta. El juego no te pide tu nombre ni tu edad.",
            "No hay anuncios, no vendemos datos y el juego no te sigue en otros sitios.",
            "Si juegas contra la IA, una empresa llamada OpenAI recibe lo que escribes. No escribas datos personales ahí.",
            "Si tienes una cuenta, puedes borrarla cuando quieras.",
          ],
        ],
      },
      {
        title: "En tu navegador",
        blocks: [
          "Las cookies son pequeñas notas que un sitio deja en tu navegador. Las nuestras solo hacen que el juego funcione, y ningún otro sitio las recibe.",
          {
            columns: COLUMNS,
            rows: [
              [
                "Una cookie con un número secreto",
                "Si juegas sin una cuenta, le dice a nuestro servidor cuál es tu partida.",
                `${GUEST_DAYS} días después de la última partida o sala en la que entras.`,
              ],
              [
                "Las cookies de tu cuenta",
                "Dicen que iniciaste sesión.",
                `Hasta que cierres sesión, o hasta ${SESSION_DAYS} días después de tu última visita.`,
              ],
              [
                "Unas cookies de pocos minutos, mientras inicias sesión",
                "Comprueban que el navegador que termina es el mismo que empezó.",
                `${LINK_MINUTES} minutos como máximo.`,
              ],
              [
                "Tu idioma, tu último apodo y que ya leíste el aviso sobre la IA",
                "Para que el juego no te lo pregunte otra vez.",
                "Hasta que borres los datos de este sitio en tu navegador.",
              ],
            ],
          },
        ],
      },
      {
        title: "En nuestro servidor, mientras juegas",
        blocks: [
          "Tu dirección de internet, o IP, es un número que ve cualquier sitio cuando lo visitas. No la guardamos, y tampoco guardamos tu correo. En su lugar guardamos códigos, y nadie puede saber la dirección o el correo a partir de ellos sin nuestra clave secreta.",
          {
            columns: COLUMNS,
            rows: [
              [
                "Tu partida: las cartas, los personajes, tu apodo y el chat con todo lo que escribes",
                "Para que puedas seguir si cierras la página o pierdes la conexión.",
                `Más o menos una hora después del final. Una partida que dejas sin terminar acaba sola después de ${RESUME_HOURS} horas. Con un amigo, ${ROOM_MINUTES} minutos después del final de la partida o de que los dos salgan.`,
              ],
              [
                "Cuántas veces empiezas partidas, entras en salas o pides enlaces para iniciar sesión, con esos códigos",
                "Para frenar a quien lo hace demasiadas veces.",
                `${LIMIT_MINUTES} minutos.`,
              ],
              [
                "Cuántas partidas empiezas contra la IA, con el código de tu dirección de internet",
                "Cada persona y cada casa tienen un límite.",
                `${AI_COUNT_DAYS} días. Sin una cuenta, tu propio número se queda ${GUEST_COUNT_DAYS} días.`,
              ],
            ],
          },
          "Si juegas con un amigo, él ve tu apodo y lo que haces en la partida. No ve tu correo ni el nombre de tu cuenta.",
        ],
      },
      {
        title: "Qué queda después de una partida",
        blocks: [
          {
            columns: COLUMNS,
            rows: [
              [
                "Una línea por cada partida terminada: cuándo acabó, el tipo de rival, el idioma, quién ganó, por qué, los turnos y, contra la IA, números como lo que costó",
                "Para saber cuánto juega la gente y cuánto cuesta la IA.",
                "No tiene límite de tiempo. Nada en ella dice quién jugó.",
              ],
              [
                "Una respuesta de la IA que reportas, con tu pregunta, el personaje de la IA y la fecha",
                "Para que podamos leerla y ver si la IA se equivocó.",
                `${REPORT_DAYS} días. Está cifrada: sin nuestra clave secreta, nadie puede leerla.`,
              ],
            ],
          },
        ],
      },
      {
        title: "Si creas una cuenta",
        blocks: [
          "No hay contraseña. Inicias sesión con un enlace que enviamos a tu correo o, si el juego tiene el botón, con Google o GitHub.",
          {
            columns: COLUMNS,
            rows: [
              ["Un código hecho a partir de tu correo. No guardamos el correo.", "Para encontrar tu cuenta cuando vuelves.", WITH_ACCOUNT],
              [
                "De Google o GitHub, solo tu primer nombre y tu número allí",
                "Para mostrarte tu nombre y para encontrar tu cuenta.",
                WITH_ACCOUNT,
              ],
              ["Cuántas partidas ganaste, perdiste y empataste", "Para mostrártelo.", WITH_ACCOUNT],
              [
                "El idioma de tu navegador y el día en que creaste la cuenta",
                "El juego todavía no los usa.",
                WITH_ACCOUNT,
              ],
              [
                "Una línea por cada navegador donde iniciaste sesión. No dice qué navegador es.",
                "Para que no tengas que iniciar sesión cada vez.",
                `Hasta que cierres sesión ahí, o hasta ${SESSION_DAYS} días después de tu última visita.`,
              ],
              [
                "Un código de cada enlace que enviamos, con el código de tu correo",
                "Para que un enlace funcione una sola vez.",
                `El enlace funciona durante ${LINK_MINUTES} minutos. Borramos su código cuando lo usas, o más o menos una hora después.`,
              ],
            ],
          },
        ],
      },
      {
        title: "Quién más recibe algo",
        blocks: [
          "Estos son todos:",
          {
            columns: ["Quién", "Qué recibe", "Para qué"],
            rows: [
              [
                "OpenAI, si juegas contra la IA",
                "Lo que escribes, las preguntas y respuestas de esa partida, y un código tuyo que no significa nada fuera de este juego. No le enviamos tu nombre, tu correo ni tu dirección de internet.",
                `La IA es suya. Puede guardar esto hasta ${OPENAI_DAYS} días para detectar abusos.`,
              ],
              [
                "El servicio que envía nuestros correos, si pides un enlace",
                "Tu correo y el enlace.",
                `Para enviártelo. Puede guardar una copia por un tiempo, por ejemplo ${EMAIL_DAYS} días.`,
              ],
              [
                "Google o GitHub, si inicias sesión con ellos",
                "Que inicias sesión en este juego.",
                "Nos dicen tu nombre y tu correo. Solo guardamos lo que dice la tabla de arriba.",
              ],
              [
                "La Last Airbender API y la wiki de Fandom",
                "Tu dirección de internet y qué navegador usas, como cualquier sitio que visitas.",
                "El juego toma de ahí las imágenes de los personajes.",
              ],
              [
                "Google Fonts",
                "Lo mismo: tu dirección de internet y qué navegador usas.",
                "El juego toma de ahí la forma de sus letras. Esta página no.",
              ],
              [
                "Las empresas donde están nuestro servidor y sus datos",
                "Todo lo que nuestro servidor recibe y guarda pasa por sus computadoras.",
                "El juego necesita una computadora que esté siempre encendida. Todavía no las elegimos.",
              ],
            ],
          },
        ],
      },
      {
        title: "Las notas de nuestro servidor",
        blocks: [
          "El servidor anota qué le pidieron, cuándo, cuánto tardó y si falló. También cuenta cosas, como cuántas partidas empiezan. Así sabemos si el juego funciona. Un servicio llamado Grafana puede recibir estas notas para hacer gráficos con ellas.",
          "Nunca tienen lo que escribes, tu apodo, tu correo, tu dirección de internet, tus cookies ni el código de una sala.",
          "Todavía no sabemos cuánto tiempo se quedan, porque no elegimos dónde estará el servidor.",
        ],
      },
      {
        title: "Qué puedes hacer",
        blocks: [
          [
            "Jugar sin una cuenta, o contra el rival sencillo, que no envía nada a OpenAI.",
            "Cerrar sesión o borrar tu cuenta. En la pantalla de inicio, elige tu nombre o «Tu cuenta», y después «Cerrar sesión» o «Borrar mi cuenta».",
            "Si la borras, tu cuenta y tus resultados desaparecen, y nadie puede recuperarlos. Una partida abierta se borra sola, más o menos un día después de tu última jugada. Las líneas de las partidas terminadas se quedan, porque nada en ellas dice que son tuyas.",
            "Borrar la cuenta no borra lo que ya tienen OpenAI o el servicio de los correos. Ellos lo guardan el tiempo que dice esta página.",
            "Borrar los datos de este sitio en tu navegador. Entonces eres alguien nuevo aquí, y pierdes una partida que dejaste abierta sin una cuenta.",
            "Escribirnos a la dirección de abajo.",
          ],
        ],
      },
    ],
  },
  parents: {
    title: "Para padres",
    lead: "Qué es este juego, qué puede hacer tu hijo o tu hija en él y qué puedes hacer tú.",
    sections: [
      {
        title: "Qué es el juego",
        blocks: [
          "Cada jugador tiene un personaje secreto de la serie Avatar: la leyenda de Aang. Se hacen preguntas, se bajan las cartas que no encajan y se adivina el personaje del otro.",
          "Es un proyecto de fans no oficial, hecho por una sola persona. No hay nada que comprar y no hay anuncios.",
          "Tu hijo o tu hija puede jugar con un amigo, contra una IA o contra un rival sencillo que no es una IA.",
        ],
      },
      {
        title: "Con un amigo, nadie puede escribir",
        blocks: [
          "Niños y adultos podrían jugar juntos. Por eso, entre dos personas no hay un chat abierto, solo listas que hicimos nosotros:",
          [
            "Las preguntas ya están escritas.",
            "Las respuestas son «Sí», «No» y «No lo sé».",
            "Los apodos son animales. Nadie ve el nombre de la cuenta de otra persona.",
          ],
          "Así, nadie puede enviarle a tu hijo o a tu hija un mensaje, un enlace o una foto por el juego.",
          "Dos personas se encuentran con el código de una sala, que una le envía a la otra. No hay una lista de jugadores ni de salas. Pero el juego no sabe quién tiene el código, así que jueguen solo con alguien que conozcan.",
        ],
      },
      {
        title: "En una llamada",
        blocks: [
          "Dos amigos también pueden jugar mientras hablan en una llamada. Esa llamada no es parte del juego: usan un teléfono u otra aplicación. No podemos oírla, y ahí no podemos proteger a tu hijo o a tu hija. Jueguen así solo con alguien que conozcan.",
        ],
      },
      {
        title: "Contra la IA",
        blocks: [
          `Este rival es una IA hecha por una empresa llamada OpenAI. Aquí tu hijo o tu hija escribe lo que quiere, y OpenAI lo recibe. Puede guardarlo hasta ${OPENAI_DAYS} días para detectar abusos.`,
          "Si un texto tiene un correo, un número de teléfono, un enlace o un nombre de usuario, el juego lo detiene antes de que OpenAI lo reciba. Pero no se da cuenta de esto:",
          ["El nombre de una persona o de una escuela.", "Dónde vive alguien.", "Un número escrito con palabras."],
          "Nadie lee una respuesta de la IA antes que tu hijo o tu hija, y puede estar equivocada. Junto a cada respuesta hay un botón para reportarla.",
          `Sin una cuenta hay ${GUEST_AI_GAMES} partida contra la IA. Con una cuenta hay ${DAILY_AI_GAMES} cada día.`,
        ],
      },
      {
        title: "El rival sencillo",
        blocks: [
          "El rival sencillo no es una IA. Solo dice frases que escribimos nosotros, y nada llega a OpenAI. No tiene límite de partidas.",
        ],
      },
      {
        title: "Las cuentas",
        blocks: [
          "Tu hijo o tu hija puede jugar sin una cuenta. Una cuenta da más partidas contra la IA, y guarda cuántas ganó, perdió y empató. Necesita un correo o, si el juego tiene el botón, Google o GitHub. No guardamos el correo, solo un código hecho a partir de él.",
        ],
      },
      {
        title: "Qué no comprueba nadie",
        blocks: [
          `El juego no pregunta la edad de nadie, y no comprueba que sus padres estén de acuerdo. Solo le dice a quien tiene menos de ${ADULT_AGE} años que primero pida permiso a sus papás: antes de la primera partida contra la IA y al iniciar sesión.`,
        ],
      },
      {
        title: "Qué puedes hacer",
        blocks: [
          [
            "Jueguen juntos, o mira la pantalla mientras juega.",
            "Elige «Jugar contra el rival sencillo».",
            "Dile que no escriba nombres, la escuela ni dónde viven.",
            "Borra la cuenta. En la pantalla de inicio, elige el nombre o «Tu cuenta», y después «Borrar mi cuenta».",
            "Escríbenos a la dirección de abajo.",
          ],
        ],
      },
    ],
  },
};
