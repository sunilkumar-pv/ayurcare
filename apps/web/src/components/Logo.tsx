import { Link } from "react-router";

/** The logo in a menu bar. It leads to that area's home page. */
export function Logo({ to }: { to: string }) {
  return (
    <Link to={to} className="shrink-0">
      <img
        src="/assets/images/ayurcare-logo.svg"
        alt="AyurCare home"
        width={176}
        height={44}
        className="h-11 w-auto"
      />
    </Link>
  );
}
