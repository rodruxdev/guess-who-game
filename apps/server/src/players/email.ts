import type { Language } from "@whox-that/core/shared";
import { createTransport } from "nodemailer";

/** Sends the link that signs a person in. Fails if the email server doesn't take it. */
export type SendLink = (email: string, link: string, language: Language) => Promise<void>;

/** The person waits for it, so a server that doesn't answer in this time has failed. */
const ANSWER_MS = 10_000;

const TEXTS: Record<Language, { subject: string; before: string; after: string }> = {
  en: {
    subject: "Your link to sign in",
    before: "Open this link to sign in. It works once, for 10 minutes:",
    after: "Open it in the same browser where you asked for it, and your game comes with you.\n\nIf you didn't ask for it, ignore this email.",
  },
  es: {
    subject: "Tu enlace para entrar",
    before: "Abre este enlace para entrar. Funciona una vez, durante 10 minutos:",
    after: "Ábrelo en el mismo navegador donde lo pediste, y tu partida irá contigo.\n\nSi no lo has pedido, ignora este correo.",
  },
  pt: {
    subject: "Seu link para entrar",
    before: "Abra este link para entrar. Ele funciona uma vez, por 10 minutos:",
    after: "Abra no mesmo navegador onde você pediu o link, e sua partida vai com você.\n\nSe você não pediu isto, ignore este e-mail.",
  },
};

/** `url` has the user and the password of the email server. */
export function createEmailSender({ url, from }: { readonly url: string; readonly from: string }): SendLink {
  const transport = createTransport({
    url,
    connectionTimeout: ANSWER_MS,
    greetingTimeout: ANSWER_MS,
    socketTimeout: ANSWER_MS,
  });
  return async (email, link, language) => {
    const { subject, before, after } = TEXTS[language];
    await transport.sendMail({ from, to: { name: "", address: email }, subject, text: `${before}\n\n${link}\n\n${after}\n` });
  };
}
