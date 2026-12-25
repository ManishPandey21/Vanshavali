const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/OPR\/|Opera/, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS X|Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

/** "Chrome on Windows" instead of a browser's technical signature (UX audit B10); null when unknown. */
export function readDevice(userAgent: string | null | undefined): { browser: string | null; system: string } | null {
  if (!userAgent) return null;
  const system = SYSTEMS.find(([re]) => re.test(userAgent))?.[1];
  if (!system) return null;
  return { browser: BROWSERS.find(([re]) => re.test(userAgent))?.[1] ?? null, system };
}
