import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { restoreHeadingFont, restoreTheme } from "./theme";
import "@fontsource/cinzel/latin-500.css";
import "@fontsource/uncial-antiqua/latin-400.css";
import "./styles.css";

restoreTheme();
restoreHeadingFont();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
