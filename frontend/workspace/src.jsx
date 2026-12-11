import React from "react";
import { createRoot } from "react-dom/client";
import App from "../shared/App.jsx";
import "../shared/style.css";
createRoot(document.getElementById("root")).render(<App site="workspace" />);
