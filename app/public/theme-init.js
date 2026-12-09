// Sets the theme before first paint (no flash). Loaded as a blocking same-origin script so the
// production Content Security Policy can forbid inline scripts.
(function () {
  try {
    var t = localStorage.getItem("clvap-theme");
    if (t !== "light" && t !== "dark") t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.dataset.theme = t;
  } catch (e) {}
})();
