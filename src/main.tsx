import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";

if (window.location.pathname.replace(/\/+$/, "").toLowerCase() === "/login") {
  window.history.replaceState(null, "", "/");
}

createRoot(document.getElementById("root")!).render(<App />);