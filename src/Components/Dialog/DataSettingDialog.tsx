import React, { useState, useEffect, useRef } from "react";
import Prefs from "../../Core/Prefs";
import PromptFormat from "../../Core/Exporter/PromptFormat";
import { FaCheckDouble } from "react-icons/fa6";
import Form from "./Form";

interface DataSettingDialogProps {
  datasettings: Record<string, any>;
  onUpdate: (data: any) => void;
  collectionid?: string;
}

const DataSettingDialog: React.FC<DataSettingDialogProps> = ({ datasettings, onUpdate, collectionid }) => {
  const [formState, setFormState] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true); // To handle async loading
  // Opening the dialog is no choice: nothing is stored until something is changed
  const changed = useRef(false);

  // Load saved state asynchronously when the component mounts
  useEffect(() => {
    const loadFormState = async () => {
      let saved: Record<string, string> = {};
      try {
        saved = PromptFormat.choices(await Prefs.get("data-settings-fields/" + collectionid, null)); // Fetch saved data
      } catch (e: any) {
        // Left closed to changes: they would replace what could not be read
        Zotero.logError(e);
        Zotero.getMainWindow().alert(`The AI data settings could not be read.\n\n${e?.message || e}`);
        return;
      }
      // Until some are chosen, all the notes and comments are sent: they are ticked, and stored so with the first change
      const parts = PromptFormat.haschosenparts(saved)
        ? {}
        : Object.assign({}, ...Object.values(datasettings).map((settings) => PromptFormat.allparts(settings)));
      setFormState({ ...parts, ...saved });
      setIsLoading(false); // Loading complete
    };

    loadFormState();
  }, [datasettings]);

  // Save updated formState asynchronously whenever it changes
  useEffect(() => {
    if (!isLoading) {
      const saveFormState = async () => {
        try {
          await Prefs.set("data-settings-fields/" + collectionid, JSON.stringify(formState));
        } catch (e: any) {
          Zotero.logError(e);
          Zotero.getMainWindow().alert(`The AI data settings could not be saved.\n\n${e?.message || e}`);
        }
      };
      if (changed.current) saveFormState();
      onUpdate(formState); // Notify parent about the update
    }
  }, [formState, isLoading]);

  const checkAll = (event: React.MouseEvent<HTMLInputElement>) => {
    const isChecked = event.currentTarget.checked;

    // Update the form state for all keys in datasettings
    const updatedState = Object.keys(datasettings).reduce(
      (acc, key) => {
        acc[key] = isChecked ? "true" : "false";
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
    changed.current = true;
    setFormState((prevState) => ({
      ...prevState,
      [key]: value,
    }));
  };

  const handleCheckboxChange = (key: string, checked: boolean) => {
    changed.current = true;
    setFormState((prevState) => ({
      ...prevState,
      [key]: checked ? "true" : "false",
    }));
  };

  if (isLoading) {
    return <div>Loading...</div>;
  }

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

export default DataSettingDialog;
