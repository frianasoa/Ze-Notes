import React, { useState, useEffect, useRef, useContext, useCallback } from "react";
import { FaRegTrashCan, FaPencil } from "react-icons/fa6";
import Utils from "../Core/Utils";
import WebPictures from "../Core/WebPictures";
import ZoteroLinks from "../Core/ZoteroLinks";
import { followlink } from "./Chat/show";
import DataContext, { useTableWindow } from "./DataContext";
import NoteTextMenu from "./MenuItems/NoteTextMenu";
import NoteImageMenu from "./MenuItems/NoteImageMenu";
import Icons from "./MenuItems/Icons";

type NoteElementProps = {
  item: Record<string, any>;
};

const NoteElement: React.FC<NoteElementProps> = ({ item }) => {
  // The pictures from the web wait for a click when the settings say so
  const [webpictures, setWebpictures] = useState(() => !WebPictures.onclick());
  const text = webpictures ? item.text : WebPictures.hold(item.text);
  const [htmls, setHtmls] = useState<any>({ Default: text });
  const ref = useRef<HTMLDivElement | null>(null);
  const context = useContext(DataContext);
  const win = useTableWindow();

  // Right-click menu for note
  const handleTextContextMenu = (event: React.MouseEvent<HTMLElement, MouseEvent>) => {
    if (context) {
      NoteTextMenu.show(context, event, item);
    }
  };

  // Right-click menu for images
  const handleImageContextMenu = useCallback(
    (event: Event) => {
      NoteImageMenu.show(event, context, item);
    },
    [context, item],
  );

  // Load images from notes and replace with data URI
  const loadImages = async () => {
    const parser = new DOMParser();
    const body = parser.parseFromString(`<div id='temp-div'>${text}</div>`, "application/xhtml+xml");
    const images: NodeListOf<HTMLImageElement> = body.querySelectorAll("img");

    for (const img_ of images) {
      const img = img_ as HTMLImageElement;
      if (img) {
        const attachmentKey = img.getAttribute("data-attachment-key");
        if (attachmentKey) {
          const attachment: any = Zotero.Items.getByLibraryAndKey(item.libraryid, attachmentKey);
          if (attachment) {
            const dataURI = await attachment.attachmentDataURI;
            img.setAttribute("src", dataURI);
          }
        }
        img.setAttribute("width", "100%");
        img.setAttribute("height", "");
      }
    }

    const updatedHtml = body.querySelector("#temp-div")?.innerHTML || "";
    const processedHtmls = Utils.splithtmlcomment(Utils.removeHiddenText(updatedHtml));
    setHtmls(processedHtmls);
  };

  useEffect(() => {
    loadImages();
  }, [text]);

  useEffect(() => ZoteroLinks.restore(ref.current), [htmls]);

  const handleClick = (event: React.MouseEvent<HTMLElement, MouseEvent>) => {
    const target = event.target as HTMLElement;
    const link = target.closest?.('a[href^="zotero://"]');
    if (!link && !target.closest?.(`.${WebPictures.held}`)) return;
    event.preventDefault();
    if (link) followlink(context?.chat, link.getAttribute("href") ?? "");
    else setWebpictures(true);
  };

  useEffect(() => {
    // Only its own: an image's menu is for the note it is in.
    const containers = ref.current?.querySelectorAll(".note-container") ?? [];

    // Attach context menu event listener to images
    const attachListeners = () => {
      containers.forEach((container: any) => {
        const images = container.querySelectorAll("img");
        images.forEach((img: any) => {
          img.addEventListener("contextmenu", handleImageContextMenu);
        });
      });
    };

    attachListeners(); // Attach initially

    // Use MutationObserver to track dynamic content changes
    const observer = new win.MutationObserver(() => {
      attachListeners();
    });

    containers.forEach((container: any) => {
      observer.observe(container, { childList: true, subtree: true });
    });

    return () => {
      observer.disconnect();
      containers.forEach((container: any) => {
        const images = container.querySelectorAll("img");
        images.forEach((img: any) => {
          img.removeEventListener("contextmenu", handleImageContextMenu);
        });
      });
    };
  }, [htmls, handleImageContextMenu, win]);

  return (
    <fieldset className="main-fieldset">
      <legend className="main-legend">
        <img className="group-icon" src={Icons.data["note"]} />
      </legend>
      <div ref={ref} data-type="note" className="note">
        {Object.keys(htmls).map((title, index) => (
          <fieldset
            className="sub-fieldsets"
            onContextMenu={handleTextContextMenu}
            key={index}
            data-noteid={item.noteid}
            style={{ marginBottom: "0.5em", border: "dotted 1px" }}
          >
            <legend className="annotation-part sub-legend" style={{ fontWeight: "bold" }} data-legend={title}>
              {title}
            </legend>
            <div
              className="note-container zcontent"
              data-legend={title}
              onClick={handleClick}
              dangerouslySetInnerHTML={{ __html: ZoteroLinks.carry(htmls[title]) }}
            ></div>
          </fieldset>
        ))}
      </div>
    </fieldset>
  );
};

export default NoteElement;
