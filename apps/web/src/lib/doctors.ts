import { useQuery } from "@tanstack/react-query";
import { doctorListResponseSchema } from "@ayurcare/shared";
import { apiGet } from "./api.ts";

/** The active doctors, for choosing one from a list. */
export function useDoctorOptions(enabled = true) {
  return useQuery({
    queryKey: ["doctors", "options"],
    queryFn: ({ signal }) => apiGet("/doctors?pageSize=100", doctorListResponseSchema, signal),
    enabled,
  });
}
