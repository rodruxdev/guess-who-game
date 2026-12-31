const READ_KEY = "whox-that.about-ai";
const READ = "read";

/** If this browser has already shown what a person has to know before the AI. AboutAiDialog.tsx has the text. */
export function hasReadAboutAi(): boolean {
  try {
    return localStorage.getItem(READ_KEY) === READ;
  } catch {
    return false;
  }
}

export function rememberAboutAi(): void {
  try {
    localStorage.setItem(READ_KEY, READ);
  } catch {
    // Storage can be blocked. It is shown again before the next game.
  }
}
