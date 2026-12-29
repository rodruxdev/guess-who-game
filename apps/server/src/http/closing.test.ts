import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createApp } from "./index";

it("answers the open requests while it closes, and doesn't wait for their connections", async () => {
  const app = createApp({ logLevel: "silent", parts: {} });
  let finish: (answer: string) => void = () => {};
  const isOpen = new Promise<void>((opened) => {
    app.get("/slow", () => {
      opened();
      return new Promise<string>((resolve) => (finish = resolve));
    });
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const answer = fetch(`${address}/slow`);
  await isOpen;

  const closed = app.close();
  await expect(fetch(`${address}/health`)).rejects.toThrow();
  finish("done");

  expect(await (await answer).text()).toBe("done");
  await closed;
});
