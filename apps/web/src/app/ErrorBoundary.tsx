import { Component, type ReactNode } from "react";
import type { ErrorReport } from "../session";
import { ErrorScreen } from "./ErrorScreen";

interface Props {
  onError: (report: ErrorReport) => void;
  hasUnfinishedGame: () => boolean;
  children: ReactNode;
}

/** The last resort for the whole app. The board has its own, so the chat survives it. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    try {
      this.props.onError({ code: "app_crashed" });
    } catch {
      // Without this, a reporter that fails would take the error screen with it.
    }
  }
  render() {
    const { hasUnfinishedGame, children } = this.props;
    return this.state.failed ? <ErrorScreen hasUnfinishedGame={hasUnfinishedGame} /> : children;
  }
}
