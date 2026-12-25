import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { AuditAction, enquiryInputSchema, Role, type WebsiteResponse } from "@ayurcare/shared";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { normalizePhone } from "../lib/phone.ts";
import { prisma } from "../lib/prisma.ts";
import { clientIp } from "../middleware/client-ip.ts";

// The public website. Anyone can call these without logging in, so they must never return
// anything about a patient: comments come without a name.
export const websiteRouter = Router();

const RECENT_COMMENTS = 6;

websiteRouter.get("/", async (_req, res) => {
  const [doctors, ratings, comments] = await Promise.all([
    prisma.user.findMany({
      where: { role: Role.DOCTOR, OR: [{ banned: false }, { banned: null }] },
      select: {
        id: true,
        name: true,
        doctorProfile: { select: { qualification: true, specialization: true, bio: true } },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    // aggregate doesn't skip soft-deleted rows by itself (see lib/prisma.ts).
    prisma.rating.aggregate({ where: { deletedAt: null }, _avg: { stars: true }, _count: true }),
    prisma.rating.findMany({
      where: {
        comment: { not: null },
        isCommentHidden: false,
        treatment: { patient: { deletedAt: null } },
      },
      select: { id: true, stars: true, comment: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: RECENT_COMMENTS,
    }),
  ]);
  const body: WebsiteResponse = {
    data: {
      doctors: doctors.map(({ id, name, doctorProfile }) => ({
        id,
        name,
        qualification: doctorProfile?.qualification ?? null,
        specialization: doctorProfile?.specialization ?? null,
        bio: doctorProfile?.bio ?? null,
      })),
      rating: { average: ratings._avg.stars, count: ratings._count },
      comments: comments.map(({ comment, createdAt, ...row }) => ({
        ...row,
        comment: comment ?? "",
        createdAt: createdAt.toISOString(),
      })),
    },
  };
  res.json(body);
});

/** Per address. The counters are kept in memory, so they start again when the server does. */
const enquiryLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  skipFailedRequests: true, // a mistake in the form doesn't count
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(
      new AppError(
        429,
        "TOO_MANY_REQUESTS",
        "Too many messages. Please try again later or call us",
      ),
    );
  },
});

websiteRouter.post("/enquiries", enquiryLimit, async (req, res) => {
  const input = enquiryInputSchema.parse(req.body);
  await prisma.$transaction(async (tx) => {
    const { id } = await tx.enquiry.create({
      data: {
        name: input.name,
        phone: input.phone ? normalizePhone(input.phone) : null,
        email: input.email ? input.email.toLowerCase() : null,
        message: input.message,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: null, // sent by a visitor
      ipAddress: clientIp(req.ip),
      action: AuditAction.CREATE,
      entity: "enquiry",
      entityId: id,
    });
  });
  res.status(204).end();
});
