import React from "react";
import ChatInfo from "../Chat/ChatInfo";
import { CHECK_ALL, allchecked } from "./parts";

// Define types for the props and form state
interface FormData {
  label: string;
  /** Shown by an (i) beside the label. */
  info?: string;
  slug: string;
  options?: string[];
  className?: string;
  style?: React.CSSProperties;
  icon?: React.ElementType; // If you are using React components as icons
  default?: string;
  callback?: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>, handler: (...args: any[]) => any) => void;
}

interface FormProps {
  data: Record<string, FormData>;
  formState: Record<string, string>;
  handleInputChange: (key: string, value: string) => void;
  handleCheckboxChange: (key: string, checked: boolean) => void;
  checkAll?: (checked: boolean) => void; // Optional function for checkAll
}

const Form: React.FC<FormProps> = ({ data, formState, handleInputChange, handleCheckboxChange, checkAll }) => {
  return (
    <tbody>
      {Object.entries(data).map(
        ([key, { label, info, slug, options, className, style, icon, default: defaultValue, callback }]) => {
          const elementId = `setting-${key}`;
          // "Check all" is ticked when all the parts are
          const value = key === CHECK_ALL ? String(allchecked(formState, data)) : (formState[key] ?? defaultValue);

          return (
            <tr key={slug}>
              <td>{icon && React.createElement(icon)}</td>
              <td>
                <label htmlFor={elementId} style={{ ...style, userSelect: "none" }}>
                  {label}
                </label>
                {info && (
                  <>
                    {" "}
                    <ChatInfo text={info} />
                  </>
                )}
              </td>
              <td>
                {options?.length === 2 && options.includes("true") && options.includes("false") ? (
                  <input
                    id={elementId}
                    type="checkbox"
                    className={className}
                    style={style}
                    checked={value === "true"}
                    data-key={key}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      if (typeof callback === "function") {
                        callback(e, handleCheckboxChange);
                      } else {
                        handleCheckboxChange(key, checked);
                      }
                    }}
                  />
                ) : options?.length ? (
                  <select id={elementId} value={value || ""} onChange={(e) => handleInputChange(key, e.target.value)}>
                    <option value="">Select an option</option>
                    {options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={elementId}
                    type="text"
                    value={formState[key] || ""}
                    // Not onChange: React, loaded without a page, misses there what is pasted with the mouse
                    onInput={(e) => handleInputChange(key, e.currentTarget.value)}
                  />
                )}
              </td>
            </tr>
          );
        },
      )}
    </tbody>
  );
};

export default Form;
