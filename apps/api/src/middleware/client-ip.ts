import type { RequestHandler } from "express";

/** Better Auth reads the client's address from this header (see lib/auth.ts). */
export const CLIENT_IP_HEADER = "x-client-ip";

/** Always overwrites the header, so a client can't send a false address. */
export const setClientIp: RequestHandler = (req, _res, next) => {
  req.headers[CLIENT_IP_HEADER] = clientIp(req.ip);
  next();
};

/** IPv4 addresses can arrive written as IPv6 (::ffff:192.0.2.1). */
export function clientIp(ip = "") {
  return ip.replace(/^::ffff:(?=\d+\.)/i, "");
}
