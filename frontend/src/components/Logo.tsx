import { Link } from 'react-router-dom';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="logo" aria-label="ITA Meet home">
      <span className="logo-mark">IT</span>
      {!compact && (
        <span>
          ITA Meet
          <small>meet smarter</small>
        </span>
      )}
    </Link>
  );
}
