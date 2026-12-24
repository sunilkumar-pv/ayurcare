/**
 * One way of writing each number, so searches and duplicate checks match however it was typed:
 * "+91 98765-43210", "098765 43210" and "9876543210" are the same.
 */
export function normalizePhone(phone: string) {
  return phone.replace(/[\s-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "");
}
