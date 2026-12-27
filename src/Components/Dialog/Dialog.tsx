import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import DialogContext, { DialogHandle } from "./DialogContext";
import styles from "./Dialog.module.css";

interface DialogProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  buttons: any[];
}

/** The size at first; the height is also the least there is, until the person gives another. */
const FIRST = { width: 600, height: 400 };
/** What is left free above and below the dialog, in pixels. */
const MARGIN = 20;

/** The height that shows all there is in the dialog, whatever its height now. */
function wantedheight(box: HTMLElement, view: Window): number {
  const { height } = box.style;
  const parts = Array.from(box.querySelectorAll("*")) as HTMLElement[];
  const scrolled = parts.map((e) => ({ e, top: e.scrollTop })).filter(({ top }) => top > 0);
  // Without a height, what fills the dialog takes only what it needs. A text area does not tell that its text is longer.
  box.style.height = "auto";
  const natural = parseFloat(view.getComputedStyle(box)?.height ?? "") || 0;
  const missing = parts
    .filter((e) => e.localName === "textarea")
    .map((e) => {
      const whole = e.scrollHeight + e.offsetHeight - e.clientHeight;
      return whole - Math.max(e.offsetHeight, e.parentElement?.clientHeight ?? 0);
    });
  box.style.height = height;
  for (const { e, top } of scrolled) e.scrollTop = top;
  // Text areas share equally what is added: the longest text decides
  return Math.ceil(natural + missing.length * Math.max(0, ...missing));
}

const Dialog: React.FC<DialogProps> = ({ title, isOpen, onClose, children, buttons }) => {
  const [size, setSize] = useState(FIRST);
  const [position, setPosition] = useState({ x: 100, y: 100 });
  // Counts the times the table's window was resized: the dialog goes back to its middle.
  const [viewed, setViewed] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  // Drawn only while the dialog is open. Its page is not always the global `document`: that is the last table opened.
  const overlay = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // What the person did with the mouse stays: the size while the table is open, the place until the dialog is closed.
  const moved = useRef(false);
  const resized = useRef(false);

  const mayclose = useRef<(() => boolean) | null>(null);
  const onclose = useRef(onClose);
  useLayoutEffect(() => {
    onclose.current = onClose;
  }, [onClose]);
  // Always the same one: moving the dialog does not draw its contents again.
  const handle = useMemo<DialogHandle>(
    () => ({
      close: () => {
        if (mayclose.current?.() !== false) onclose.current();
      },
      guard: (ask) => {
        mayclose.current = ask;
        return () => {
          mayclose.current = null;
        };
      },
    }),
    [],
  );

  // As high as its contents need, up to the table's window. While it is open it only grows: it does not jump at each
  // change. Its own height is no change of the contents, so that measuring does not call for measuring again.
  useLayoutEffect(() => {
    const view = overlay.current?.ownerDocument.defaultView;
    const dialog = box.current;
    if (!view || !dialog) return;
    moved.current = false;
    let height = FIRST.height;
    const fit = () => {
      if (resized.current) return;
      const top = moved.current ? dialog.getBoundingClientRect().top : MARGIN;
      const fitted = Math.max(height, Math.min(wantedheight(dialog, view), view.innerHeight - top - MARGIN));
      height = fitted;
      setSize((size) => (size.height === fitted ? size : { ...size, height: fitted }));
    };
    const refit = () => {
      height = FIRST.height;
      fit();
      setViewed((times) => times + 1);
    };
    fit();
    // The contents often come after the dialog: they are read first, or a text is added to them.
    const changes = new view.MutationObserver(fit);
    changes.observe(dialog, { childList: true, subtree: true });
    view.addEventListener("resize", refit);
    return () => {
      changes.disconnect();
      view.removeEventListener("resize", refit);
    };
  }, [isOpen]);

  useLayoutEffect(() => {
    const view = overlay.current?.ownerDocument.defaultView;
    if (view && !moved.current) {
      const centerX = (view.innerWidth - size.width) / 2;
      const centerY = (view.innerHeight - size.height) / 2;
      setPosition({ x: centerX, y: centerY });
    }
  }, [isOpen, size.width, size.height, viewed]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setDragging(true);
    setStartPos({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (dragging) {
      moved.current = true;
      setPosition({ x: e.clientX - startPos.x, y: e.clientY - startPos.y });
    }
    if (resizing) {
      moved.current = true;
      resized.current = true;
      setSize({
        width: Math.max(200, e.clientX - position.x),
        height: Math.max(150, e.clientY - position.y),
      });
    }
  };

  const handleMouseUp = () => {
    setDragging(false);
    setResizing(false);
  };

  useEffect(() => {
    const page = overlay.current?.ownerDocument;
    if (!page) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handle.close();
      }
    };
    page.addEventListener("keydown", handleKeyDown);
    return () => {
      page.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handle]);

  useEffect(() => {
    const page = overlay.current?.ownerDocument;
    if (!page) return;
    page.addEventListener("mousemove", handleMouseMove);
    page.addEventListener("mouseup", handleMouseUp);
    return () => {
      page.removeEventListener("mousemove", handleMouseMove);
      page.removeEventListener("mouseup", handleMouseUp);
    };
  });

  // Hooks must run on every render; bail out only after them.
  if (!isOpen) return null;

  const inline_styles = {
    overlay: {
      position: "fixed" as const,
      top: 0,
      left: 0,
      width: "100vw",
      height: "100vh",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 3000,
    },
    content: {
      position: "absolute" as const,
      top: `${position.y}px`,
      left: `${position.x}px`,
      backgroundColor: "white",
      borderRadius: "0.5em",
      width: `${size.width}px`,
      height: `${size.height}px`,
      padding: "0.2em",
      boxShadow: "0 4px 8px rgba(0, 0, 0, 0.2)",
      cursor: dragging ? "grabbing" : "default",
      display: "flex",
      flexDirection: "column" as const,
    },

    header: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      cursor: "grab",
      padding: "0.5em",
      height: "2em",
    },
    closeButton: {
      background: "none",
      border: "none",
      fontSize: "1.5rem",
      cursor: "pointer",
    },
    body: {
      flex: "1",
      overflow: "auto" as const,
      boxSizing: "border-box" as const,
      height: "calc(100% - 2em)",
      padding: "0.5em",
      width: "100%",
    },
    buttonwrapper: {
      textAlign: "right" as const,
      padding: "0.3em",
    },
    resizeHandle: {
      position: "absolute" as const,
      width: "10px",
      height: "10px",
      backgroundColor: "transparent",
      bottom: 0,
      right: 0,
      cursor: "se-resize",
    },
  };

  return (
    <div ref={overlay} style={inline_styles.overlay} className={styles.overlay} onClick={handle.close}>
      <div
        ref={box}
        style={inline_styles.content}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div
          className={styles.header}
          style={inline_styles.header}
          onMouseDown={handleMouseDown}
          onMouseUp={() => setDragging(false)}
        >
          <h3>{title}</h3>
          <button style={inline_styles.closeButton} onClick={handle.close}>
            &times;
          </button>
        </div>
        <div className={styles.body} style={inline_styles.body}>
          <DialogContext.Provider value={handle}>{children}</DialogContext.Provider>
        </div>

        <div style={inline_styles.buttonwrapper}>
          {buttons?.map((button, index) => (
            <button key={index} onClick={button.action} className={button.primary ? styles.primary : undefined}>
              {button.label}
            </button>
          ))}
        </div>

        <div
          style={inline_styles.resizeHandle}
          onMouseDown={(e) => {
            setResizing(true);
            e.stopPropagation();
          }}
        />
      </div>
    </div>
  );
};

export default Dialog;
