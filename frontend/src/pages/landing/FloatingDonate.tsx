import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heart } from "lucide-react";

/**
 * Donate button pinned to the bottom corner of the public heritage pages. It leads to the support
 * section (an in-page anchor on the landing page, `/about#support` elsewhere). It appears once the
 * visitor has scrolled past the start of the page, so it never sits over the hero's own buttons on
 * a phone, and steps aside while the support section is on screen, so it never covers the donation
 * form it points to. While hidden it is also out of the tab order and the accessibility tree.
 */
export function FloatingDonate({ to, tone = "rust" }: { to: string; tone?: "rust" | "gold" }) {
  const { t } = useTranslation();
  const [scrolled, setScrolled] = useState(false);
  const [supportVisible, setSupportVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const section = document.getElementById("support");
    if (!section || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setSupportVisible(entries.some((e) => e.isIntersecting)), { threshold: 0.15 });
    io.observe(section);
    return () => io.disconnect();
  }, []);

  const shown = scrolled && !supportVisible;
  const props = {
    className: `fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full px-5 py-3 font-sans text-sm font-semibold shadow-lg transition ${tone === "gold" ? "bg-gradient-to-b from-[#f7d57a] to-[#e3a93a] text-night-950 shadow-black/40 hover:from-[#fbe09a] hover:to-[#eab54d]" : "bg-rust text-cream shadow-cocoa/30 hover:bg-terracotta"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold motion-reduce:transition-none sm:right-6 sm:bottom-6 print:hidden ${
      shown ? "" : "pointer-events-none translate-y-4 opacity-0"
    }`,
    "aria-hidden": shown ? undefined : true,
    tabIndex: shown ? undefined : -1,
  };
  const content = (
    <>
      <Heart className={`size-4 ${tone === "gold" ? "fill-night-950" : "fill-cream"}`} aria-hidden />
      {t("landing.support.floating")}
    </>
  );
  // An in-page anchor stays a plain link so the browser scrolls to it; another page goes through the router.
  return to.startsWith("#") ? (
    <a href={to} {...props}>
      {content}
    </a>
  ) : (
    <Link to={to} {...props}>
      {content}
    </Link>
  );
}
