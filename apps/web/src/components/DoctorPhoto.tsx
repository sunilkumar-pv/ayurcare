/** The default picture for a doctor. Doctors can't upload their own photo yet. */
export function DoctorPhoto() {
  return (
    <img
      src="/assets/images/doctor-placeholder.svg"
      alt=""
      width={80}
      height={80}
      className="size-20 shrink-0 rounded-full border-2 border-white shadow-md shadow-emerald-900/15"
    />
  );
}
