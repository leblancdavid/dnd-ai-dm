import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { restoreTheme, restoreTypography } from "./theme";
import "@fontsource/cinzel/latin-500.css";
import "@fontsource/uncial-antiqua/latin-400.css";
import "./styles.css";

restoreTheme();
restoreTypography();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
