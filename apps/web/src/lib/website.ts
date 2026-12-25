import { useQuery } from "@tanstack/react-query";
import { websiteResponseSchema } from "@ayurcare/shared";
import { apiGet } from "./api.ts";

/** The doctors, ratings and comments that the public pages show. */
export function useWebsite() {
  return useQuery({
    queryKey: ["website"],
    queryFn: ({ signal }) => apiGet("/website", websiteResponseSchema, signal),
    staleTime: 60_000,
  });
}
