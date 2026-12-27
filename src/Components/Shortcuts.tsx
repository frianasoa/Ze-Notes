import { useEffect } from "react";
import Prefs from "../Core/Prefs";
import Shortcut from "../Core/Shortcut";
import { useTableWindow } from "./DataContext";

const Shortcuts = () => {
  const win = useTableWindow();
  useEffect(() => {
    let zoom = 1.0;
    const minZoom = 0.5;
    const maxZoom = 3.0;
    const step = 0.1;

    const applyZoom = (newZoom: number) => {
      zoom = Math.min(maxZoom, Math.max(minZoom, newZoom));

      // Apply zoom to the table content only, not the entire wrapper
      const table = win.document.querySelector(".main-table") as HTMLElement;
      const tableHeaders = win.document.querySelectorAll(".main-table thead th") as NodeListOf<HTMLElement>;

      if (table) {
        // Set font size for the table content
        table.style.fontSize = `${zoom}em`;

        // Optionally, adjust headers as well
        // tableHeaders.forEach((header) => {
        // header.style.fontSize = `${zoom}em`;
        // });

        Prefs.set("page-zoom", zoom.toFixed(2));
      }
    };

    const initZoom = async () => {
      const savedZoom = parseFloat((await Prefs.get("page-zoom")) || "1.0");
      applyZoom(savedZoom);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (Shortcut.ispressed(e) && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        applyZoom(zoom + step);
      } else if (Shortcut.ispressed(e) && e.key === "-") {
        e.preventDefault();
        applyZoom(zoom - step);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        applyZoom(zoom - Math.sign(e.deltaY) * step);
      }
    };

    initZoom();

    win.addEventListener("keydown", handleKeyDown);
    win.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      win.removeEventListener("keydown", handleKeyDown);
      win.removeEventListener("wheel", handleWheel);
    };
  }, [win]);

  return null;
};

export default Shortcuts;
