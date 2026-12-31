import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { type Page, TextPage } from "./app/pages";
import "./index.css";

/** For the pages that aren't the game. The HTML of each one says which it is. */
const root = document.getElementById("root")!;
createRoot(root).render(
  <StrictMode>
    <TextPage page={root.dataset.page as Page} />
  </StrictMode>,
);
