import React from "react";
import { FaNoteSticky, FaQuoteLeft, FaBook, FaUserPen, FaCheckDouble } from "react-icons/fa6";

const DataSettings = {
  filesafename(name: string): string {
    return name
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9\-]/g, "");
  },

  generate(item: any) {
    /**
      Annotation-part is also used in notes
      May need to use a cleaner name to refer to both
    */

    const datasettings_ = Array.from(item.data.table.querySelectorAll(".annotation-part")).reduce(
      (acc: Record<string, any>, e: any) => {
        const label = e.innerText.trim();
        const key = `display-data-${label}`;

        if (label) {
          acc[key] = {
            label: label,
            slug: DataSettings.filesafename(label),
            options: ["true", "false"],
            default: "false",
            className: "data-checkbox",
            icon: FaNoteSticky,
          };
        }
        return acc;
      },
      {},
    );

    const checkall = {
      label: "All the parts below",
      info:
        "Ticks or unticks all the lines below. Each one is a name you wrote between [[ ]] in a note or a comment, " +
        'such as [[Summary]]. What you wrote without a name is called "Main comment", unless you changed it in the settings.',
      style: { fontWeight: "bolder" },
      slug: "--check-all--",
      className: "data-checkbox",
      options: ["true", "false"],
      default: "true",
      icon: FaCheckDouble,
      callback: (
        event: React.ChangeEvent<HTMLInputElement>,
        handleCheckboxChange: (key: string, checked: boolean) => void,
      ) => {
        const checked = event.currentTarget.checked;
        event.currentTarget
          .closest("table")
          ?.querySelectorAll("input[type='checkbox']")
          ?.forEach((i: Element) => {
            const input = i as HTMLInputElement;
            const key = input.dataset.key || "";
            handleCheckboxChange(key, checked);
          });
      },
    };

    const quote = {
      label: "Quotes",
      info: "The words you highlighted in the PDF.",
      slug: "quote",
      className: "data-checkbox",
      options: ["true", "false"],
      default: "true",
      icon: FaQuoteLeft,
    };

    const citation = {
      label: "Sources",
      info: "After each quote and picture, such as (Rakoto 2021, p. 17).",
      slug: "source",
      options: ["true", "false"],
      className: "data-checkbox",
      default: "true",
      icon: FaBook,
    };

    const author = {
      label: "Author and year in the sources",
      info: "Without them, a source is only the page: (p. 17).",
      slug: "author",
      options: ["true", "false"],
      className: "data-checkbox",
      default: "true",
      icon: FaUserPen,
    };

    const datasettings__ = typeof datasettings_ === "object" && datasettings_ !== null ? datasettings_ : {};

    /** Sort settings by key */
    const datasettings___ = Object.keys(datasettings__)
      .sort()
      .reduce((sortedObj: Record<string, unknown>, key: string) => {
        sortedObj[key] = datasettings__[key];
        return sortedObj;
      }, {});

    return {
      "Quotes and pictures": {
        displayquote: quote,
        displaycitation: citation,
        displayauthor: author,
      },
      "Notes and comments": { checkall: checkall, ...datasettings___ },
    };
  },
};

export default DataSettings;
