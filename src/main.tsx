import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
const Workspace = React.lazy(() => import("./features/operations/Workspace"));
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {window.location.pathname === "/operations" ? (
      <React.Suspense fallback={<p>Loading incident workspace…</p>}>
        <Workspace />
      </React.Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
