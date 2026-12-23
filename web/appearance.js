// Run before loading the city index so first paint uses the saved appearance.
const appearance = (() => {
  const os = matchMedia("(prefers-color-scheme: dark)");
  const native = window.Droid;
  let mode = "system";
  try {
    mode =
      native?.appearance?.() ||
      localStorage.getItem("offscript-appearance") ||
      "system";
  } catch {}
  if (!["light", "dark", "system"].includes(mode)) mode = "system";
  function render() {
    const dark =
      mode === "dark" ||
      (mode === "system" && (native?.systemDark?.() ?? os.matches));
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = dark
      ? "#161618"
      : "#fcfbf8";
    native?.bars?.(mode);
  }
  os.addEventListener("change", render);
  render();
  return {
    render,
    get mode() {
      return mode;
    },
    select(next) {
      mode = next;
      render();
      if (!native) localStorage.setItem("offscript-appearance", mode);
    },
  };
})();
