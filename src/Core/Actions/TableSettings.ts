import {
  FaFolder,
  FaTag,
  FaTableCellsLarge,
  FaHighlighter,
  FaTags,
  FaCircleXmark,
  FaIcons,
  FaTableList,
  FaUserPen,
  FaCalendarDay,
  FaHeading,
  FaBuilding,
  FaNewspaper,
  FaBook,
  FaShapes,
  FaLink,
  FaBarcode,
  FaGlobe,
  FaLayerGroup,
  FaListOl,
  FaFileLines,
  FaAlignLeft,
  FaClock,
  FaMicrophoneLines,
} from "react-icons/fa6";
import Display from "../Display";

const TableSettings = {
  generate(item: any) {
    // The other displays have no icons and no frames, in the files neither
    const boxes = Display.mode() === "boxes";
    return {
      Styles: {
        removetdstyle: {
          label: "Remove cell colors",
          info: "The cells lose the colors chosen for their columns. The headings keep theirs.",
          slug: "remove-td-style",
          options: ["true", "false"],
          default: "false",
          icon: FaTableCellsLarge,
        },
        removehighlights: {
          label: "Remove highlights",
          slug: "remove-highlights",
          options: ["true", "false"],
          default: "false",
          icon: FaHighlighter,
        },
        ...(boxes && {
          removeicons: {
            label: "Remove icons",
            slug: "remove-group-icons",
            options: ["true", "false"],
            default: "false",
            icon: FaIcons,
          },
        }),
      },

      Headings: {
        ...(boxes && {
          removemainlegends: {
            label: "Remove headings of notes and highlights",
            info: "The heading in the frame of each note and highlight, with its icon. The text stays.",
            slug: "remove-main-legends",
            options: ["true", "false"],
            default: "false",
            icon: FaTags,
          },
        }),
        removesublegends: {
          label: "Remove headings of parts",
          info: "The names written between [[ ]] in notes and comments, such as [[Summary]]. The text stays.",
          slug: "remove-sub-legends",
          options: ["true", "false"],
          default: "false",
          icon: FaTag,
        },
      },

      Contents: {
        removeempty: {
          label: "Remove empty parts",
          slug: "remove-empty-element",
          options: ["true", "false"],
          default: "true",
          icon: FaCircleXmark,
        },
      },

      Output: {
        createfolder: {
          label: "Create save folder",
          info: "The file is saved in a new folder of the same name, with its pictures beside it. Not for Word.",
          slug: "create-folder",
          options: ["true", "false"],
          default: "false",
          icon: FaFolder,
        },
      },

      "One Word file per paper: layout": {
        ydocxstyle: {
          label: "Layout",
          info:
            'When saved as "Word Documents (Flat, ZIP)". Normal: the name of each column is a heading above its text. ' +
            "Interview: it is written before each paragraph, as the speaker is in a transcript.",
          slug: "ydocx-style",
          options: ["Normal", "Interview"],
          default: "Normal",
          icon: FaMicrophoneLines,
        },
      },

      "One Word file per paper: details of the paper": {
        ydocxmetadata: {
          label: "Add a table of details",
          info: 'At the top of each file, when saved as "Word Documents (Flat, ZIP)". It has the details ticked below.',
          slug: "ydocx-metadata-table",
          options: ["true", "false"],
          default: "true",
          icon: FaTableList,
        },
        ydocxmetaauthor: {
          label: "Author",
          slug: "ydocx-meta-author",
          options: ["true", "false"],
          default: "true",
          icon: FaUserPen,
        },
        ydocxmetayear: {
          label: "Year",
          slug: "ydocx-meta-year",
          options: ["true", "false"],
          default: "true",
          icon: FaCalendarDay,
        },
        ydocxmetatitle: {
          label: "Title",
          slug: "ydocx-meta-title",
          options: ["true", "false"],
          default: "true",
          icon: FaHeading,
        },
        ydocxmetapublisher: {
          label: "Publisher",
          slug: "ydocx-meta-publisher",
          options: ["true", "false"],
          default: "true",
          icon: FaBuilding,
        },
        ydocxmetajournal: {
          label: "Journal / Publication",
          slug: "ydocx-meta-journal",
          options: ["true", "false"],
          default: "false",
          icon: FaNewspaper,
        },
        ydocxmetabooktitle: {
          label: "Book Title",
          slug: "ydocx-meta-book-title",
          options: ["true", "false"],
          default: "false",
          icon: FaBook,
        },
        ydocxmetaitemtype: {
          label: "Item Type",
          slug: "ydocx-meta-item-type",
          options: ["true", "false"],
          default: "false",
          icon: FaShapes,
        },
        ydocxmetadoi: {
          label: "DOI",
          slug: "ydocx-meta-doi",
          options: ["true", "false"],
          default: "false",
          icon: FaLink,
        },
        ydocxmetaisbn: {
          label: "ISBN",
          slug: "ydocx-meta-isbn",
          options: ["true", "false"],
          default: "false",
          icon: FaBarcode,
        },
        ydocxmetaurl: {
          label: "URL",
          slug: "ydocx-meta-url",
          options: ["true", "false"],
          default: "false",
          icon: FaGlobe,
        },
        ydocxmetavolume: {
          label: "Volume",
          slug: "ydocx-meta-volume",
          options: ["true", "false"],
          default: "false",
          icon: FaLayerGroup,
        },
        ydocxmetaissue: {
          label: "Issue",
          slug: "ydocx-meta-issue",
          options: ["true", "false"],
          default: "false",
          icon: FaListOl,
        },
        ydocxmetapages: {
          label: "Pages",
          slug: "ydocx-meta-pages",
          options: ["true", "false"],
          default: "false",
          icon: FaFileLines,
        },
        ydocxmetaabstract: {
          label: "Abstract",
          slug: "ydocx-meta-abstract",
          options: ["true", "false"],
          default: "false",
          icon: FaAlignLeft,
        },
        ydocxmetadateadded: {
          label: "Date Added",
          slug: "ydocx-meta-date-added",
          options: ["true", "false"],
          default: "false",
          icon: FaClock,
        },
        ydocxmetatags: {
          label: "Tags",
          slug: "ydocx-meta-tags",
          options: ["true", "false"],
          default: "false",
          icon: FaTags,
        },
      },
    };
  },
};

export default TableSettings;
