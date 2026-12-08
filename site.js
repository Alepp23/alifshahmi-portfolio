(() => {
  "use strict";

  const home = document.querySelector(".home");
  const stage = home.querySelector(".stage");
  const figure = home.querySelector(".figure-control");
  const panel = document.querySelector(".site-panel");
  const heading = panel.querySelector("h2");
  const content = panel.querySelector(".panel-content");
  const disciplineNav = document.querySelector(".disciplines");

  const categories = new Map([...disciplineNav.querySelectorAll("a")].map(link => [link.hash, link.textContent]));
  const panels = new Map([
    ["#contacts", ["Contacts", { label: "GitHub", href: "https://github.com/Alepp23" }]],
    ...[...categories].filter(([hash]) => !document.getElementById(hash.slice(1)))
      .map(([hash, title]) => [hash, [title, "No projects added yet."]])
  ]);
  let opener;
  let previousHash = "";

  function refresh(focus) {
    const hash = location.hash;
    const details = panels.get(hash);
    if (details) {
      const [title, value] = details;
      const body = document.createElement("p");
      if (typeof value === "string") {
        body.textContent = value;
      } else {
        const link = document.createElement("a");
        link.href = value.href;
        link.textContent = value.label;
        body.append(link);
      }
      heading.textContent = title;
      content.replaceChildren(body);
      stage.setAttribute("data-panel", "");
      if (!panel.open) panel.showModal();
      return;
    }

    if (panel.open) panel.close();
    if (hash === "#portfolio") document.getElementById("typography").scrollIntoView();
    if (hash === "#action-figs" && focus) {
      stage.dispatchEvent(new Event("figure:reset"));
      figure.focus({ preventScroll: true });
    }
  }

  document.addEventListener("click", event => {
    const link = event.target.closest("[data-panel-link]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    opener = link;
    previousHash = panels.has(location.hash) ? "" : location.hash;
    if (link.hash === location.hash) refresh(false);
  });
  panel.querySelector(".panel-close").addEventListener("click", () => panel.close());
  panel.addEventListener("click", event => {
    if (event.target === panel) panel.close();
  });
  panel.addEventListener("close", () => {
    stage.removeAttribute("data-panel");
    if (panels.has(location.hash)) history.replaceState(null, "", previousHash || location.pathname + location.search);
    opener?.focus({ preventScroll: true });
  });
  window.addEventListener("hashchange", () => refresh(true));
  refresh(false);
})();
