import type { FastifyInstance, FastifyReply } from "fastify";

/** An answer is only data, so nothing in it may run, load anything or be shown in another page. */
const ALWAYS = {
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  // The address of a link has its token.
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
/** For a year, the browser never asks this address without encryption. */
const WITH_HTTPS = { "strict-transport-security": "max-age=31536000" };

export const safeHeaders = (isHttps: boolean) => ({ ...ALWAYS, ...(isHttps && WITH_HTTPS) });

export function addHeaders(app: FastifyInstance, headers: Parameters<FastifyReply["headers"]>[0]) {
  app.addHook("onRequest", (_request, reply, next) => {
    reply.headers(headers);
    next();
  });
}
