function parseEntryScene(value) {
  if (typeof value !== "string") return "";
  try {
    const decoded = decodeURIComponent(value);
    if (/^[a-f0-9]{24}$/.test(decoded)) return decoded;
    const path = decoded.startsWith("/") ? decoded.slice(1) : decoded;
    if (!path.startsWith("pages/entry/index?")) return "";
    const params = path.split("?")[1].split("&");
    const scene = params.find((part) => part.startsWith("scene="));
    const code = scene ? decodeURIComponent(scene.slice(6)) : "";
    return /^[a-f0-9]{24}$/.test(code) ? code : "";
  } catch {
    return "";
  }
}

module.exports = { parseEntryScene };
