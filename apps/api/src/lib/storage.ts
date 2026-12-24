import type { prisma } from "./prisma.ts";

// All access to file contents goes through here, so they can move from PostgreSQL to S3 later.

type Db = Pick<typeof prisma, "attachmentFile">;

/** Pass the transaction that creates the attachment, so neither is saved without the other. */
export async function saveFile(db: Db, attachmentId: string, content: Uint8Array) {
  await db.attachmentFile.create({ data: { attachmentId, content: new Uint8Array(content) } });
}

export async function readFile(db: Db, attachmentId: string) {
  const file = await db.attachmentFile.findUniqueOrThrow({ where: { attachmentId } });
  return Buffer.from(file.content);
}
