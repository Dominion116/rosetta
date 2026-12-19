import { ArrowRight } from "../components/Icons";

export function NotFound() {
  return (
    <div className="not-found-page">
      <div className="container not-found">
        <p className="eyebrow">Error 404</p>
        <h1 className="display-md not-found__title">This byte is not in the file.</h1>
        <p className="lede not-found__lede">
          The page you asked for does not exist or has moved. Head home, open the workbench to decode a file, or read the documentation.
        </p>
        <div className="not-found__actions">
          <a href="/app" className="btn btn--primary btn--lg">
            Open the workbench
            <ArrowRight />
          </a>
          <a href="/" className="btn btn--secondary btn--lg">
            Back to home
          </a>
          <a href="/docs" className="btn btn--ghost btn--lg">
            Documentation
          </a>
        </div>
      </div>
    </div>
  );
}
