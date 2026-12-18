import OfflineFarm from "./OfflineFarm.jsx";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles/tokens.css";
import "./night.css";
import "./community.css";
import "./styles/app.css";
import "./styles/alert.css";
import "./styles/field.css";
import "./styles/base.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <OfflineFarm><App /></OfflineFarm>
  </React.StrictMode>
);
