// Run the Prisma CLI under Bun (`bun --bun prisma ...`, wrapped by the db:* scripts)
// so Bun loads DATABASE_URL from .env (or .env.test when NODE_ENV=test).
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
