import { useRef } from "react";
import { ArrowRight } from "../components/Icons";
import { HeroArt } from "./HeroArt";

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  return (
    <section className="hero" ref={ref} aria-labelledby="hero-title">
      <HeroArt host={ref} />
      <div className="container hero__content">
        <p className="hero__hint mono" aria-hidden="true">
          Move across the bytes to decode them
        </p>
        <h1 id="hero-title" className="display hero__title">
          Read files nobody can open, and prove every byte
        </h1>
        <div className="hero__actions">
          <a href="/app" className="btn btn--primary btn--lg">
            Try an example
            <ArrowRight size={16} />
          </a>
          <a href="/#how" className="btn btn--secondary btn--lg">
            See how it works
          </a>
        </div>
        <div className="hero__row">
          <p className="hero__step">Drop 3 to 10 files in a format nobody remembers. A language model proposes the layout.</p>
          <ArrowRight size={20} className="hero__arrow" />
          <p className="hero__step">Plain code rebuilds each file byte for byte to check it.</p>
          <p className="hero__aside">
            <span className="muted">Proposals by</span> a language model, checked by code
          </p>
        </div>
      </div>
    </section>
  );
}
