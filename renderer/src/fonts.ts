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

const SAMPLE = "Aā–‘1अर्जुनक्ष";

/** Settled when every typeface can be measured and drawn. */
export const fontsReady: Promise<unknown> = (() => {
  const faces = ["400", "600", "700"].flatMap((w) => [`${w} 20px "Noto Sans"`, `${w} 20px "Noto Sans Devanagari"`]);
  return Promise.all([...faces, '600 20px "Noto Serif"', '600 20px "Noto Serif Devanagari"'].map((f) => document.fonts.load(f, SAMPLE))).then((loaded) => {
    if (loaded.some((l) => l.length === 0)) throw new Error("fonts_missing");
  });
})();
