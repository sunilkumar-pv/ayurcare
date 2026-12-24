import { authClient } from "../lib/auth-client.ts";

export function HomePage() {
  const { data: session } = authClient.useSession();
  return <h1 className="text-2xl font-semibold">Welcome, {session?.user.name}</h1>;
}
