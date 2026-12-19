import { ArrowRight } from "./Icons";

export function StickyCta({ href = "/app", label = "Try an example" }: { href?: string; label?: string }) {
  return (
    <div className="sticky-cta" role="region" aria-label="Quick action">
      <span className="sticky-cta__note">No account · files stay in your browser</span>
      <a href={href} className="btn btn--primary sticky-cta__btn">
        {label}
        <ArrowRight size={14} />
      </a>
    </div>
  );
}
