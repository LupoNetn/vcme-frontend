// "Ada Lovelace" -> "AL", for avatar placeholders when a camera is off.
export const initialsOf = (name) => {
    if (!name) return "?";
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("");
};
