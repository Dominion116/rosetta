import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";
import { StickyCta } from "./components/StickyCta";
import { Landing } from "./landing/Landing";
import { DesignPage } from "./design/DesignPage";
import { AppFlow } from "./app/AppFlow";
import { Docs } from "./pages/Docs";
import { Privacy } from "./pages/Privacy";
import { Terms } from "./pages/Terms";
import { NotFound } from "./pages/NotFound";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/landing.css";
import "./styles/design.css";
import "./styles/app.css";
import "./styles/pages.css";

const path = window.location.pathname.replace(/\/+$/, "") || "/";
const isDesign = path === "/design";
const isApp = path === "/app" || path.startsWith("/app/");
const isDocs = path === "/docs";
const isPrivacy = path === "/privacy";
const isTerms = path === "/terms";
const isKnown = path === "/" || isDesign || isApp || isDocs || isPrivacy || isTerms;

type PageMeta = { title: string; description: string };

const META: Record<string, PageMeta> = {
  "/": {
    title: "Rosetta: unknown file formats, decoded and proven",
    description: "Rosetta reads files nobody can open. A language model proposes the layout; plain code rebuilds every file byte for byte to prove it.",
  },
  "/app": {
    title: "Workbench · Rosetta",
    description: "Drop 3 to 10 files in an unknown binary format. Analysers and a language model propose a layout; the RDL engine rebuilds every byte to prove it.",
  },
  "/docs": {
    title: "Documentation · Rosetta",
    description: "How Rosetta works: evidence levels, RDL nodes, exactness rules, analysers, the proposal loop, API reference and exports.",
  },
  "/design": {
    title: "Design system · Rosetta",
    description: "Rosetta's design tokens, evidence colours and patterns, type scale, components and motion rules.",
  },
  "/privacy": {
    title: "Privacy · Rosetta",
    description: "What stays in your browser, what leaves it, third-party services and retention for the Rosetta demo.",
  },
  "/terms": {
    title: "Terms of Service · Rosetta",
    description: "Plain-language terms for using the Rosetta demo: acceptable use, model output, third parties and liability.",
  },
  "/404": {
    title: "Page not found · Rosetta",
    description: "The page you asked for does not exist. Return to Rosetta's landing page, open the workbench or read the documentation.",
  },
};

function upsert(selector: string, tag: "meta" | "link", attrs: Record<string, string>): void {
  let el = document.head.querySelector(selector) as HTMLElement | null;
  if (!el) {
    el = document.createElement(tag);
    document.head.appendChild(el);
  }
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
}

function applyMeta(key: string): void {
  const meta = META[key] ?? META["/404"]!;
  const canonicalPath = key === "/404" ? "/" : key;
  const url = `https://rosetta-lake.vercel.app${canonicalPath === "/" ? "/" : canonicalPath}`;
  document.title = meta.title;
  upsert('meta[name="description"]', "meta", { name: "description", content: meta.description });
  upsert('meta[property="og:title"]', "meta", { property: "og:title", content: meta.title });
  upsert('meta[property="og:description"]', "meta", { property: "og:description", content: meta.description });
  upsert('meta[property="og:url"]', "meta", { property: "og:url", content: url });
  upsert('meta[name="twitter:title"]', "meta", { name: "twitter:title", content: meta.title });
  upsert('meta[name="twitter:description"]', "meta", { name: "twitter:description", content: meta.description });
  upsert('link[rel="canonical"]', "link", { rel: "canonical", href: url });
}

const metaKey = isKnown ? (isApp ? "/app" : path) : "/404";
applyMeta(metaKey);

function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav />
      <main id="main" tabIndex={-1}>
        {isDesign ? <DesignPage /> : isApp ? <AppFlow /> : isDocs ? <Docs /> : isPrivacy ? <Privacy /> : isTerms ? <Terms /> : isKnown ? <Landing /> : <NotFound />}
      </main>
      <Footer />
      {!isApp && <StickyCta />}
    </>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
