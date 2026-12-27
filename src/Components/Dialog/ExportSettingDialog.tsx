import React, { useState, useEffect } from "react";
import Prefs from "../../Core/Prefs";
import { FaCheckDouble } from "react-icons/fa6";
import Tabs from "../Tabs/Tabs";
import Form from "./Form";
import ExportKinds from "./ExportKinds";
import { chosenfirst } from "../../Core/Exporter/kinds";
import PromptFormat from "../../Core/Exporter/PromptFormat";
import { CHECK_ALL, allchecked, firstparts } from "./parts";

/** Whether the options of this group change something in this kind of file. */
const isfor = (group: string, kind: string) => {
  if (group.startsWith("One Word file per paper")) return kind === "zip";
  return group !== "Output" || !["docx", "zip"].includes(kind);
};

interface ExportSettingDialogProps {
  datasettings: Record<string, any>;
  tablesettings: Record<string, any>;
  onUpdate: (data: any) => void;
  collectionid?: string;
}

const ExportSettingDialog: React.FC<ExportSettingDialogProps> = ({
  datasettings,
  tablesettings,
  onUpdate,
  collectionid,
}) => {
  const [formState, setFormState] = useState<Record<string, string>>({});
  const [kind, setKind] = useState(chosenfirst()[0].ending);
  const [isLoading, setIsLoading] = useState(true); // To handle async loading

  // Load saved state asynchronously when the component mounts
  useEffect(() => {
    const buildDefaults = (groups: Record<string, any>) =>
      Object.values(groups).reduce(
        (acc, group) => {
          Object.entries(group as Record<string, any>).forEach(([key, value]) => {
            acc[key] = (value as any).default || "";
          });
          return acc;
        },
        {} as Record<string, string>,
      );

    const loadFormState = async () => {
      // Seed every known field's default first (covers a fresh dialog and any field added since
      // the last save), then layer the user's saved choices on top so their picks still win.
      const defaultState = { ...buildDefaults(datasettings), ...buildDefaults(tablesettings) };
      const savedState = await Prefs.get("export-fields/" + collectionid, null); // Fetch saved data
      const savedFields = PromptFormat.choices(savedState);

      setFormState({ ...defaultState, ...savedFields, ...firstparts(savedFields, defaultState) });
      setKind(chosenfirst(savedFields.filetype)[0].ending);
      setIsLoading(false); // Loading complete
    };

    loadFormState();
  }, [datasettings, tablesettings]);

  // Save updated formState asynchronously whenever it changes
  useEffect(() => {
    if (!isLoading) {
      const choices = { ...formState, filetype: kind };
      const saveFormState = async () => {
        await Prefs.set("export-fields/" + collectionid, JSON.stringify(choices));
      };
      saveFormState();
      onUpdate(choices); // Notify parent about the update
    }
  }, [formState, isLoading, kind]);

  const checkAll = (isChecked: boolean) => {
    const updatedState = Object.values(datasettings).reduce(
      (acc, group) => {
        Object.keys(group).forEach((key) => {
          acc[key] = isChecked ? "true" : "false";
        });
        return acc;
      },
      {} as Record<string, string>,
    );

    setFormState((prevState) => ({
      ...prevState,
      ...updatedState,
    }));
  };

  const handleInputChange = (key: string, value: string) => {
    setFormState((prevState) => ({
      ...prevState,
      [key]: value,
    }));
  };

  const handleCheckboxChange = (key: string, checked: boolean) => {
    setFormState((prevState) => {
      const state = { ...prevState, [key]: checked ? "true" : "false" };
      // Stored as it is seen: it tells later that the parts were chosen, even when none is ticked
      return { ...state, [CHECK_ALL]: String(allchecked(state, state)) };
    });
  };

  if (isLoading) {
    return <div>Loading...</div>;
  }

  const Table: React.FC = () => {
    return (
      <>
        {Object.entries(tablesettings)
          .filter(([key]) => isfor(key, kind))
          .map(([key, settings]) => (
            <fieldset key={key}>
              <legend>{key}</legend>
              <table>
                <Form
                  data={settings}
                  formState={formState}
                  handleInputChange={handleInputChange}
                  handleCheckboxChange={handleCheckboxChange}
                />
              </table>
            </fieldset>
          ))}
      </>
    );
  };

  const Data: React.FC = () => {
    return (
      <>
        {Object.entries(datasettings).map(([key, settings]) => (
          <fieldset key={key}>
            <legend>{key}</legend>
            <table>
              <Form
                data={settings}
                formState={formState}
                handleInputChange={handleInputChange}
                handleCheckboxChange={handleCheckboxChange}
              />
            </table>
          </fieldset>
        ))}
      </>
    );
  };

  const tabs = [
    {
      title: "What goes in the file",
      content: Data,
    },
    {
      title: "Advanced settings",
      content: Table,
    },
  ];

  return (
    <>
      <ExportKinds chosen={kind} onChoose={setKind} />
      <Tabs tabs={tabs} />
    </>
  );
};

export default ExportSettingDialog;
