import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";
import { Landing } from "./landing/Landing";
import { DesignPage } from "./design/DesignPage";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/landing.css";
import "./styles/design.css";

const path = window.location.pathname.replace(/\/+$/, "") || "/";
const isDesign = path === "/design";

function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav />
      <main id="main" tabIndex={-1}>
        {isDesign ? <DesignPage /> : <Landing />}
      </main>
      <Footer />
    </>
  );
}

if (isDesign) document.title = "Design system · Rosetta";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
