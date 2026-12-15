import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
const PublicDemo = React.lazy(() => import("./features/operations/PublicDemo"));
const Workspace = React.lazy(() => import("./features/operations/Workspace"));
if (location.pathname === "/")
  location.replace("/demo" + location.search + location.hash);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {window.location.pathname === "/demo" &&
    (new URLSearchParams(location.search).get("sandbox") === "public" ||
      new URLSearchParams(location.search).get("public-demo") === "1") ? (
      <React.Suspense fallback={<p>Opening SETU demo…</p>}>
        <PublicDemo />
      </React.Suspense>
    ) : window.location.pathname === "/operations" ? (
      <React.Suspense fallback={<p>Loading incident workspace…</p>}>
        <Workspace />
      </React.Suspense>
    ) : location.pathname === "/" ? null : location.pathname === "/demo" ? (
      <App />
    ) : (
      <main>
        <h1>SETU · 404</h1>
        <a href="/demo">Return to the SETU demo</a>
      </main>
    )}
  </React.StrictMode>,
);
