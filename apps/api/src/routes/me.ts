import { Router } from "express";
import type { MeResponse } from "@ayurcare/shared";
import { requireAuth } from "../middleware/auth.ts";

export const meRouter = Router();

meRouter.get("/", requireAuth, (req, res) => {
  const body: MeResponse = { data: req.user! };
  res.json(body);
});
