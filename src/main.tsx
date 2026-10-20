import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Identidad del build publicado (diagnóstico; sin secretos).
window.__APP_BUILD__ = __APP_BUILD__;
console.info("[build]", __APP_BUILD__);

createRoot(document.getElementById("root")!).render(<App />);
