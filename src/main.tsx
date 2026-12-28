import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { registerPWA } from "./libs/pwa.ts";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD) {
  const startPWA = () => {
    void registerPWA(import.meta.env.BASE_URL);
  };
  if (document.readyState === "complete") {
    startPWA();
  } else {
    window.addEventListener("load", startPWA, { once: true });
  }
}
