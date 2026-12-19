import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/heebo";
import App from "./App";
import { registerServiceWorker } from "./services/pwa";
import "./styles/index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

registerServiceWorker();
