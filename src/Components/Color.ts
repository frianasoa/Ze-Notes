const Color = {
  addopacity(v: string, opacity: number) {
    let r = v;
    const isrgb = v.includes("rgb(");
    const isrgba = v.includes("rgba(");
    const ishex = v.includes("#");
    if (isrgba) {
      r = v.substring(0, v.lastIndexOf(",")) + ", " + (opacity / 255).toFixed(1) + ")";
    } else if (ishex) {
      r = v.substring(0, 7) + "" + Color.tohex(opacity);
    } else if (isrgb) {
      r = v.replace(")", ", " + (opacity / 255).toFixed(1) + ")");
      r = r.replace("rgb(", "rgba(");
    }
    return r;
  },

  /** Whether a colour, which may be see-through, is light over the dark theme's cells: its text is then to be dark. */
  lightondark(v: string): boolean {
    const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})([\da-f]{2})?$/i.exec(v?.trim() ?? "");
    const rgb = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(v?.trim() ?? "");
    const parts = hex ?? rgb;
    if (!parts) return false;
    const read = (part: string) => (hex ? parseInt(part, 16) : parseFloat(part));
    const opacity = parts[4] === undefined ? 1 : read(parts[4]) / (hex ? 255 : 1);
    const [r, g, b] = parts.slice(1, 4).map((part) => {
      const channel = (read(part) * opacity + 0x12 * (1 - opacity)) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    // Above this luminance, black text has more contrast than white
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179;
  },

  tohex(opacity: number) {
    const hex = "0123456789ABCDEF";
    return hex.charAt((opacity - (opacity % 16)) / 16) + hex.charAt(opacity % 16);
  },

  rgbaToHex(rgba: string): string {
    const result = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+),?\s*([\d\.]+)?\)/);
    if (!result) throw new Error("Invalid RGBA format");

    const r = parseInt(result[1]);
    const g = parseInt(result[2]);
    const b = parseInt(result[3]);
    const a = result[4] !== undefined ? Math.round(parseFloat(result[4]) * 255) : 255;

    const toHex = (n: number) => n.toString(16).padStart(2, "0");

    return `#${toHex(r)}${toHex(g)}${toHex(b)}${a !== 255 ? toHex(a) : ""}`;
  },
};

export default Color;
