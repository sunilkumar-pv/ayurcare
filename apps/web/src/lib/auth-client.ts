import { createAuthClient } from "better-auth/react";

// No baseURL: the API is on the same origin (Vite proxies /api in development).
export const authClient = createAuthClient();
