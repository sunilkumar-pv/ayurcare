/** The error of a whole form, such as a request that the server rejected. */
export function FormError({ message }: { message?: string }) {
  return (
    message && (
      <p role="alert" className="text-sm text-red-700">
        {message}
      </p>
    )
  );
}
