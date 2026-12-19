import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";
import { Landing } from "./landing/Landing";
import { DesignPage } from "./design/DesignPage";
import { AppFlow } from "./app/AppFlow";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/landing.css";
import "./styles/design.css";
import "./styles/app.css";

const path = window.location.pathname.replace(/\/+$/, "") || "/";
const isDesign = path === "/design";
const isApp = path === "/app" || path.startsWith("/app/");

function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav />
      <main id="main" tabIndex={-1}>
        {isDesign ? <DesignPage /> : isApp ? <AppFlow /> : <Landing />}
      </main>
      <Footer />
    </>
  );
}

if (isDesign) document.title = "Design system · Rosetta";
if (isApp) document.title = "Workbench · Rosetta";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
