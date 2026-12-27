import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/** jsdom has no modal dialogs yet. This covers what the app uses: open, close and Escape. */
if (typeof HTMLDialogElement !== "undefined" && !("showModal" in HTMLDialogElement.prototype)) {
  const onEscape = (event: Event) => {
    const dialog = event.currentTarget as HTMLDialogElement;
    if ((event as KeyboardEvent).key !== "Escape") return;
    if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
  };
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
      this.addEventListener("keydown", onEscape);
      this.querySelector<HTMLElement>("button:enabled, input, [tabindex]")?.focus();
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
      this.removeEventListener("keydown", onEscape);
      this.dispatchEvent(new Event("close"));
    },
  });
}

afterEach(() => {
  cleanup();
});
