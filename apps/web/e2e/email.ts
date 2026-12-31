import { once } from "node:events";
import { createServer } from "node:net";

/** Where the server of these tests sends its emails. */
export const EMAIL_PORT = 4319;

/** An email server on this computer. It accepts everything, and sends nothing. */
export async function startEmailServer() {
  let last = "";
  const server = createServer((socket) => {
    let waiting = "";
    let isEmail = false;
    const say = (line: string) => socket.write(`${line}\r\n`);
    socket.on("error", () => undefined);
    socket.on("data", (part) => {
      waiting += part.toString("latin1");
      for (;;) {
        const end = isEmail ? "\r\n.\r\n" : "\r\n";
        const at = waiting.indexOf(end);
        if (at < 0) return;
        const sent = waiting.slice(0, at);
        waiting = waiting.slice(at + end.length);
        if (isEmail) last = sent;
        isEmail = !isEmail && sent === "DATA";
        if (sent === "QUIT") return void socket.end("221 bye\r\n");
        say(isEmail ? "354 go on" : "250 fine");
      }
    });
    say("220 ready");
  }).listen(EMAIL_PORT, "127.0.0.1");
  await once(server, "listening");
  return {
    /** The one of the last email. An email has short lines, and writes "=" as "=3D". */
    lastLink: (): string => /http:\S+/.exec(last.replace(/=\r\n/g, "").replace(/=3D/g, "="))?.[0] ?? "",
    close: () => void server.close(),
  };
}
