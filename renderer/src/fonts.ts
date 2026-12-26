/** The same letters on every machine: the app's own typefaces, bundled (SIL Open Font License).
 * Other scripts (Tamil, Bengali, …) come from the fonts installed on the render worker. */
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-sans/700.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "@fontsource/noto-sans-devanagari/700.css";
import "@fontsource/noto-serif/600.css";
import "@fontsource/noto-serif-devanagari/600.css";
import { cancelRender, continueRender, delayRender } from "remotion";

const SAMPLE = "Aā–‘1अर्जुनक्ष";

/** No frame is drawn, and no name measured, before the letters are there. */
export function loadFonts() {
  if (typeof document === "undefined") return;
  const wait = delayRender("fonts");
  const faces = ["400", "600", "700"].flatMap((w) => [`${w} 20px "Noto Sans"`, `${w} 20px "Noto Sans Devanagari"`]);
  Promise.all([...faces, '600 20px "Noto Serif"', '600 20px "Noto Serif Devanagari"'].map((f) => document.fonts.load(f, SAMPLE)))
    .then(() => continueRender(wait))
    .catch((e) => cancelRender(e));
}
