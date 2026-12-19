import { useEffect, useId, useRef, useState } from "react";
import { NAV, isGroup, type NavGroup } from "../data/site";
import { ChevronDown, CloseIcon, MenuIcon } from "./Icons";

function DesktopGroup({ group, open, onToggle, onClose }: { group: NavGroup; open: boolean; onToggle: () => void; onClose: () => void }) {
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <li
      className="nav__item"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          onClose();
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="nav__link nav__trigger"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        {group.label}
        <ChevronDown className="nav__chevron" />
      </button>
      <div id={panelId} className="nav__panel" data-open={open} hidden={!open}>
        <ul>
          {group.items.map((item) => (
            <li key={item.label}>
              <a className="nav__panel-link" href={item.href} onClick={onClose}>
                <span className="nav__panel-title">{item.label}</span>
                {item.description && <span className="nav__panel-desc">{item.description}</span>}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function MobileGroup({ group, onNavigate }: { group: NavGroup; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <li className="mnav__group">
      <button type="button" className="mnav__row" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        {group.label}
        <ChevronDown size={18} className="nav__chevron" />
      </button>
      <ul id={listId} className="mnav__sub" hidden={!open}>
        {group.items.map((item) => (
          <li key={item.label}>
            <a href={item.href} className="mnav__sublink" onClick={onNavigate}>
              <span>{item.label}</span>
              {item.description && <span className="mnav__desc">{item.description}</span>}
            </a>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function Nav() {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileId = useId();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close menus on outside click.
  useEffect(() => {
    if (!openGroup && !mobileOpen) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [openGroup, mobileOpen]);

  // Escape closes the mobile menu and returns focus to its button.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // Leaving desktop width with the mobile menu open closes it.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => mq.matches && setMobileOpen(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const closeAll = () => {
    setOpenGroup(null);
    setMobileOpen(false);
  };

  return (
    <header ref={barRef} className="nav" data-scrolled={scrolled || mobileOpen}>
      <div className="container nav__inner">
        <a href="/" className="wordmark" aria-label="Rosetta, home">
          <img className="wordmark__mark" src="/logo.svg" alt="Rosetta logo" width={26} height={26} />
          Rosetta
        </a>

        <nav aria-label="Main" className="nav__desktop">
          <ul className="nav__list">
            {NAV.map((entry) =>
              isGroup(entry) ? (
                <DesktopGroup
                  key={entry.label}
                  group={entry}
                  open={openGroup === entry.label}
                  onToggle={() => setOpenGroup((g) => (g === entry.label ? null : entry.label))}
                  onClose={() => setOpenGroup(null)}
                />
              ) : (
                <li key={entry.label} className="nav__item">
                  <a className="nav__link" href={entry.href}>
                    {entry.label}
                  </a>
                </li>
              ),
            )}
          </ul>
        </nav>

        <div className="nav__end">
          <a href="/app" className="btn btn--primary btn--sm nav__cta">
            Try an example
          </a>
          <button
            ref={menuButtonRef}
            type="button"
            className="nav__burger"
            aria-expanded={mobileOpen}
            aria-controls={mobileId}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            onClick={() => {
              setMobileOpen((o) => !o);
              setOpenGroup(null);
            }}
          >
            {mobileOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      <nav id={mobileId} aria-label="Main, mobile" className="mnav" hidden={!mobileOpen}>
        <ul className="container mnav__list">
          {NAV.map((entry) =>
            isGroup(entry) ? (
              <MobileGroup key={entry.label} group={entry} onNavigate={closeAll} />
            ) : (
              <li key={entry.label} className="mnav__group">
                <a className="mnav__row" href={entry.href} onClick={closeAll}>
                  {entry.label}
                </a>
              </li>
            ),
          )}
          <li className="mnav__group">
            <a className="mnav__row" href="/design" onClick={closeAll}>
              Design system
            </a>
          </li>
          <li className="mnav__cta">
            <a href="/app" className="btn btn--primary btn--lg" onClick={closeAll}>
              Try an example
            </a>
          </li>
        </ul>
      </nav>
    </header>
  );
}
