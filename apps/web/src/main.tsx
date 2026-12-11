import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { restoreTheme } from "./theme";
import "./styles.css";

restoreTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
