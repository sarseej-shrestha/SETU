import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
const PublicDemo = React.lazy(() => import("./features/operations/PublicDemo"));
const Workspace = React.lazy(() => import("./features/operations/Workspace"));
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {window.location.pathname !== "/operations" &&
    new URLSearchParams(location.search).get("public-demo") === "1" ? (
      <React.Suspense fallback={<p>Opening SETU demo…</p>}>
        <PublicDemo />
      </React.Suspense>
    ) : window.location.pathname === "/operations" ? (
      <React.Suspense fallback={<p>Loading incident workspace…</p>}>
        <Workspace />
      </React.Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
