import React from "react";
import type { TableChat } from "./state";
import styles from "./Chat.module.css";

type ChatBoundaryProps = {
  chat: TableChat;
  children: React.ReactNode;
};

/** A chat that cannot be drawn must not take the table away with it. */
class ChatBoundary extends React.Component<ChatBoundaryProps, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  componentDidCatch(error: Error) {
    Zotero.logError(error);
  }

  render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <button
        type="button"
        className={styles.opener}
        onClick={() => {
          // Closed, and without the chat that failed: it can be opened again from the list
          this.props.chat.set({ open: false, chatid: null, choice: { labels: [] } });
          this.setState({ hasFailed: false });
        }}
      >
        The chat could not be shown. Close it
      </button>
    );
  }
}

export default ChatBoundary;
