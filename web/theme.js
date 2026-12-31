// Light or dark: follow the device until the student picks one, then remember that choice.
// This runs before the page appears, so the wrong colours never flash.
const device = matchMedia("(prefers-color-scheme: dark)");
let picked = null;
try { picked = localStorage.getItem("lab-theme"); } catch { /* storage is blocked, so follow the device */ }

function showTheme() {
  const dark = picked ? picked === "dark" : device.matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const button = document.getElementById("theme");
  if (button) button.textContent = dark ? "Light mode" : "Dark mode";
}

showTheme();
device.addEventListener("change", showTheme);
document.addEventListener("DOMContentLoaded", () => {
  showTheme();
  document.getElementById("theme").addEventListener("click", () => {
    picked = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("lab-theme", picked); } catch { /* not saved */ }
    showTheme();
  });
});
