import { type QueryClient, useQuery } from "@tanstack/react-query";
import { type Appointment, type AppointmentStatus, slotsResponseSchema } from "@ayurcare/shared";
import { apiGet } from "./api.ts";

export const statusLabels: Record<AppointmentStatus, string> = {
  BOOKED: "Booked",
  ARRIVED: "Arrived",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No-show",
};

/** The patient, or the caller when no patient is linked. */
export function bookedFor({ patient, callerName, callerPhone }: Appointment) {
  return patient ?? { name: callerName ?? "Unknown", phone: callerPhone };
}

export function useSlots(doctorId: string, date: string) {
  return useQuery({
    queryKey: ["slots", doctorId, date],
    queryFn: ({ signal }) =>
      apiGet(`/doctors/${doctorId}/slots?date=${date}`, slotsResponseSchema, signal),
    enabled: doctorId !== "" && date !== "",
  });
}

/** After anything that changes a booking, or the hours and days that can be booked. */
export async function reloadAppointments(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["appointments"] }),
    queryClient.invalidateQueries({ queryKey: ["slots"] }),
  ]);
}

/** Said after a change to the calendar, when it makes bookings impossible. */
export function affectedMessage(affected: Appointment[]) {
  if (affected.length === 0) return "";
  const count =
    affected.length === 1 ? "1 appointment needs" : `${affected.length} appointments need`;
  return ` ${count} rescheduling: see the Appointments page.`;
}
