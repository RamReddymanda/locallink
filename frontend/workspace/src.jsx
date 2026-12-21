import React from "react";
import { createRoot } from "react-dom/client";
import App from "../shared/App.jsx";
import "../shared/style.css";
import "../shared/app.css";
const Routes = React.lazy(() => import("./routes"));
createRoot(document.getElementById("root")).render(
  <App routes={Routes} site="workspace" />,
);
