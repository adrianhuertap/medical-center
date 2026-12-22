import { Link } from 'react-router';

export function NotFound() {
  return (
    <main className="standalone-page">
      <h1>Page not found</h1>
      <p>
        There is no page at this address. Check it for typos, or start again from your home page.
      </p>
      <Link to="/">Go to your home page</Link>
    </main>
  );
}
