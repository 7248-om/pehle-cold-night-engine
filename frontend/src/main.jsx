import OfflineFarm from "./OfflineFarm.jsx";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import LiveApp from "./live/LiveApp.jsx";
import "./styles/tokens.css";
import "./night.css";
import "./community.css";
import "./styles/app.css";
import "./styles/alert.css";
import "./styles/field.css";
import "./styles/base.css";

// "?app=live" is the real website: accounts, farms and live forecasts. Everything else is the demo.
const isLive = new URLSearchParams(window.location.search).get("app") === "live";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {isLive ? <LiveApp /> : <OfflineFarm><App /></OfflineFarm>}
  </React.StrictMode>
);
