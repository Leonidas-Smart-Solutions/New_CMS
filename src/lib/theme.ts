/**
 * Runs in <head> before the page paints, so a dark-mode user never sees a white flash
 * and a collapsed sidebar doesn't jump open. Keys match ThemeToggle.tsx and Shell.tsx.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark");if(localStorage.getItem("sidebar")==="collapsed")document.documentElement.dataset.sidebar="collapsed";}catch(e){}})();`;
