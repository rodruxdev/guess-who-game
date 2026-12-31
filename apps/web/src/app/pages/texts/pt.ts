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

const COLUMNS = ["O quê", "Para quê", "Até quando"] as const;
const WITH_ACCOUNT = "Até você apagar a conta.";

export const pt: Texts = {
  draft: "Este texto é um rascunho. Ele ainda não foi revisado por um advogado.",
  lastChange: "Última mudança:",
  toGame: "Ir para o jogo",
  languages: "Idioma",
  contact: { title: "Contato", write: "Escreva para:", nobody: "Ainda não há um endereço de contato." },
  privacy: {
    title: "Privacidade",
    lead: "O que este jogo sabe sobre você, para quê e por quanto tempo. Uma única pessoa faz este jogo, como projeto pessoal.",
    sections: [
      {
        title: "Em poucas palavras",
        blocks: [
          [
            "Você pode jogar sem uma conta. O jogo não pede seu nome nem sua idade.",
            "Não há anúncios, não vendemos dados e o jogo não segue você em outros sites.",
            "Se você joga contra a IA, uma empresa chamada OpenAI recebe o que você escreve. Não escreva dados pessoais ali.",
            "Se você tem uma conta, pode apagá-la quando quiser.",
          ],
        ],
      },
      {
        title: "No seu navegador",
        blocks: [
          "Cookies são pequenas notas que um site deixa no seu navegador. Os nossos só fazem o jogo funcionar, e nenhum outro site recebe esses cookies.",
          {
            columns: COLUMNS,
            rows: [
              [
                "Um cookie com um número secreto",
                "Se você joga sem uma conta, ele diz ao nosso servidor qual jogo é o seu.",
                `${GUEST_DAYS} dias depois do último jogo ou sala em que você entra.`,
              ],
              [
                "Os cookies da sua conta",
                "Eles dizem que você entrou na sua conta.",
                `Até você sair da conta, ou até ${SESSION_DAYS} dias depois da sua última visita.`,
              ],
              [
                "Alguns cookies de poucos minutos, enquanto você faz login",
                "Eles conferem se o navegador que termina é o mesmo que começou.",
                `${LINK_MINUTES} minutos no máximo.`,
              ],
              [
                "Seu idioma, seu último apelido e que você já leu o aviso sobre a IA",
                "Para o jogo não perguntar de novo.",
                "Até você apagar os dados deste site no seu navegador.",
              ],
            ],
          },
        ],
      },
      {
        title: "No nosso servidor, enquanto você joga",
        blocks: [
          "Seu endereço de internet, ou IP, é um número que qualquer site vê quando você entra nele. Não guardamos esse endereço, e também não guardamos seu e-mail. No lugar deles guardamos códigos, e ninguém consegue descobrir o endereço ou o e-mail a partir dos códigos sem a nossa chave secreta.",
          {
            columns: COLUMNS,
            rows: [
              [
                "Seu jogo: as cartas, os personagens, seu apelido e o chat com tudo o que você escreve",
                "Para você poder continuar se fechar a página ou perder a conexão.",
                `Mais ou menos uma hora depois do fim. Um jogo que você deixa pela metade termina sozinho depois de ${RESUME_HOURS} horas. Com um amigo, ${ROOM_MINUTES} minutos depois do fim do jogo ou depois que vocês dois saem.`,
              ],
              [
                "Quantas vezes você começa jogos, entra em salas ou pede links para fazer login, com esses códigos",
                "Para frear quem faz isso vezes demais.",
                `${LIMIT_MINUTES} minutos.`,
              ],
              [
                "Quantos jogos você começa contra a IA, com o código do seu endereço de internet",
                "Cada pessoa e cada casa têm um limite.",
                `${AI_COUNT_DAYS} dias. Sem uma conta, o seu próprio número fica por ${GUEST_COUNT_DAYS} dias.`,
              ],
            ],
          },
          "Se você joga com um amigo, ele vê seu apelido e o que você faz no jogo. Ele não vê seu e-mail nem o nome da sua conta.",
        ],
      },
      {
        title: "O que fica depois de um jogo",
        blocks: [
          {
            columns: COLUMNS,
            rows: [
              [
                "Uma linha para cada jogo terminado: quando acabou, o tipo de rival, o idioma, quem ganhou, por quê, os turnos e, contra a IA, números como o custo",
                "Para saber quanto as pessoas jogam e quanto custa a IA.",
                "Não tem limite de tempo. Nada nela diz quem jogou.",
              ],
              [
                "Uma resposta da IA que você relata, com sua pergunta, o personagem da IA e a data",
                "Para podermos ler e ver se a IA errou.",
                `${REPORT_DAYS} dias. Ela é criptografada: sem a nossa chave secreta, ninguém consegue ler.`,
              ],
            ],
          },
        ],
      },
      {
        title: "Se você cria uma conta",
        blocks: [
          "Não há senha. Você entra com um link que enviamos para seu e-mail ou, se o jogo tiver o botão, com o Google ou o GitHub.",
          {
            columns: COLUMNS,
            rows: [
              ["Um código feito a partir do seu e-mail. Não guardamos o e-mail.", "Para encontrar sua conta quando você volta.", WITH_ACCOUNT],
              [
                "Do Google ou do GitHub, só seu primeiro nome e seu número lá",
                "Para mostrar seu nome a você e para encontrar sua conta.",
                WITH_ACCOUNT,
              ],
              ["Quantos jogos você ganhou, perdeu e empatou", "Para mostrar isso a você.", WITH_ACCOUNT],
              [
                "O idioma do seu navegador e o dia em que você criou a conta",
                "O jogo ainda não usa esses dados.",
                WITH_ACCOUNT,
              ],
              [
                "Uma linha para cada navegador em que você entrou na conta. Ela não diz qual navegador é.",
                "Para você não ter que fazer login toda vez.",
                `Até você sair da conta ali, ou até ${SESSION_DAYS} dias depois da sua última visita.`,
              ],
              [
                "Um código de cada link que enviamos, com o código do seu e-mail",
                "Para um link funcionar só uma vez.",
                `O link funciona por ${LINK_MINUTES} minutos. Apagamos o código dele quando você usa o link, ou mais ou menos uma hora depois.`,
              ],
            ],
          },
        ],
      },
      {
        title: "Quem mais recebe algo",
        blocks: [
          "Estes são todos:",
          {
            columns: ["Quem", "O que recebe", "Para quê"],
            rows: [
              [
                "A OpenAI, se você joga contra a IA",
                "O que você escreve, as perguntas e respostas desse jogo, e um código seu que não significa nada fora deste jogo. Não enviamos seu nome, seu e-mail nem seu endereço de internet.",
                `A IA é dela. Ela pode guardar isso por até ${OPENAI_DAYS} dias para detectar abusos.`,
              ],
              [
                "O serviço que envia nossos e-mails, se você pede um link",
                "Seu e-mail e o link.",
                `Para enviar o link a você. Ele pode guardar uma cópia por um tempo, como ${EMAIL_DAYS} dias.`,
              ],
              [
                "O Google ou o GitHub, se você faz login com eles",
                "Que você faz login neste jogo.",
                "Eles nos dizem seu nome e seu e-mail. Só guardamos o que a tabela acima diz.",
              ],
              [
                "A Last Airbender API e a wiki do Fandom",
                "Seu endereço de internet e qual navegador você usa, como qualquer site em que você entra.",
                "O jogo pega ali as imagens dos personagens.",
              ],
              [
                "O Google Fonts",
                "O mesmo: seu endereço de internet e qual navegador você usa.",
                "O jogo pega ali o formato das letras. Esta página não.",
              ],
              [
                "As empresas onde ficam nosso servidor e os dados dele",
                "Tudo o que nosso servidor recebe e guarda passa pelos computadores delas.",
                "O jogo precisa de um computador que fique sempre ligado. Ainda não escolhemos essas empresas.",
              ],
            ],
          },
        ],
      },
      {
        title: "As anotações do nosso servidor",
        blocks: [
          "O servidor anota o que pediram a ele, quando, quanto demorou e se falhou. Ele também conta coisas, como quantos jogos começam. Assim sabemos se o jogo funciona. Um serviço chamado Grafana pode receber essas anotações para fazer gráficos com elas.",
          "Elas nunca têm o que você escreve, seu apelido, seu e-mail, seu endereço de internet, seus cookies nem o código de uma sala.",
          "Ainda não sabemos por quanto tempo elas ficam, porque não escolhemos onde o servidor vai estar.",
        ],
      },
      {
        title: "O que você pode fazer",
        blocks: [
          [
            "Jogar sem uma conta, ou contra o rival simples, que não envia nada à OpenAI.",
            "Sair ou apagar sua conta. Na tela inicial, escolha seu nome ou “Sua conta”, e depois “Sair da conta” ou “Apagar minha conta”.",
            "Se você apagar, sua conta e seus resultados somem, e ninguém consegue trazê-los de volta. Um jogo aberto some sozinho, mais ou menos um dia depois da sua última jogada. As linhas dos jogos terminados ficam, porque nada nelas diz que são suas.",
            "Apagar a conta não apaga o que a OpenAI ou o serviço dos e-mails já têm. Eles guardam isso pelo tempo que esta página diz.",
            "Apagar os dados deste site no seu navegador. Então você é alguém novo aqui, e perde um jogo que deixou aberto sem uma conta.",
            "Escrever para nós, no endereço abaixo.",
          ],
        ],
      },
    ],
  },
  parents: {
    title: "Para os pais",
    lead: "O que é este jogo, o que seu filho ou sua filha pode fazer nele e o que você pode fazer.",
    sections: [
      {
        title: "O que é o jogo",
        blocks: [
          "Cada jogador tem um personagem secreto da série Avatar: A Lenda de Aang. Os dois fazem perguntas, abaixam as cartas que não combinam e tentam adivinhar o personagem do outro.",
          "É um projeto de fãs não oficial, feito por uma única pessoa. Não há nada para comprar e não há anúncios.",
          "Seu filho ou sua filha pode jogar com um amigo, contra uma IA ou contra um rival simples que não é uma IA.",
        ],
      },
      {
        title: "Com um amigo, ninguém pode escrever",
        blocks: [
          "Crianças e adultos poderiam jogar juntos. Por isso, entre duas pessoas não há um chat aberto, só listas que nós fizemos:",
          [
            "As perguntas já estão escritas.",
            "As respostas são “Sim”, “Não” e “Não sei”.",
            "Os apelidos são animais. Ninguém vê o nome da conta de outra pessoa.",
          ],
          "Assim, ninguém pode enviar ao seu filho ou à sua filha uma mensagem, um link ou uma foto pelo jogo.",
          "Duas pessoas se encontram com o código de uma sala, que uma envia para a outra. Não há uma lista de jogadores nem de salas. Mas o jogo não sabe quem tem o código, então joguem só com alguém que vocês conhecem.",
        ],
      },
      {
        title: "Em uma chamada",
        blocks: [
          "Dois amigos também podem jogar enquanto conversam em uma chamada. Essa chamada não faz parte do jogo: eles usam um telefone ou outro aplicativo. Não podemos ouvi-la, e ali não podemos proteger seu filho ou sua filha. Joguem assim só com alguém que vocês conhecem.",
        ],
      },
      {
        title: "Contra a IA",
        blocks: [
          `Este rival é uma IA feita por uma empresa chamada OpenAI. Aqui seu filho ou sua filha escreve o que quiser, e a OpenAI recebe. Ela pode guardar isso por até ${OPENAI_DAYS} dias para detectar abusos.`,
          "Se um texto tem um e-mail, um número de telefone, um link ou um nome de usuário, o jogo o barra antes que a OpenAI receba. Mas ele não percebe isto:",
          ["O nome de uma pessoa ou de uma escola.", "Onde alguém mora.", "Um número escrito por extenso."],
          "Ninguém lê uma resposta da IA antes do seu filho ou da sua filha, e ela pode estar errada. Ao lado de cada resposta há um botão para relatar o erro.",
          `Sem uma conta, há ${GUEST_AI_GAMES} jogo contra a IA. Com uma conta, há ${DAILY_AI_GAMES} por dia.`,
        ],
      },
      {
        title: "O rival simples",
        blocks: [
          "O rival simples não é uma IA. Ele só diz frases que nós escrevemos, e nada vai para a OpenAI. Ele não tem limite de jogos.",
        ],
      },
      {
        title: "As contas",
        blocks: [
          "Seu filho ou sua filha pode jogar sem uma conta. Uma conta dá mais jogos contra a IA e guarda quantos foram ganhos, perdidos e empatados. Ela precisa de um e-mail ou, se o jogo tiver o botão, do Google ou do GitHub. Não guardamos o e-mail, só um código feito a partir dele.",
        ],
      },
      {
        title: "O que ninguém confere",
        blocks: [
          `O jogo não pergunta a idade de ninguém e não confere se os pais concordam. Ele só diz a quem tem menos de ${ADULT_AGE} anos que primeiro peça permissão aos pais: antes do primeiro jogo contra a IA e ao fazer login.`,
        ],
      },
      {
        title: "O que você pode fazer",
        blocks: [
          [
            "Joguem juntos, ou olhe a tela durante o jogo.",
            "Escolha “Jogar contra o rival simples”.",
            "Peça que não escreva nomes, a escola nem onde vocês moram.",
            "Apague a conta. Na tela inicial, escolha o nome ou “Sua conta”, e depois “Apagar minha conta”.",
            "Escreva para nós, no endereço abaixo.",
          ],
        ],
      },
    ],
  },
};
