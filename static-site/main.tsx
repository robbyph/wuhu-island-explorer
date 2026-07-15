import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import WuhuExplorer from "../app/WuhuExplorer";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WuhuExplorer />
  </StrictMode>,
);
