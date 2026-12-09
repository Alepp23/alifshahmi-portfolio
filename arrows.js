document.addEventListener("DOMContentLoaded", () => {
  const arrows = [
    [".work-arrows button:first-child,.reader-controls button:first-child,[data-rack-previous]","arrow-left"],
    [".work-arrows button:last-child,.reader-controls button:last-child,[data-rack-next]","arrow-right"]
  ];
  for (const [selector,direction] of arrows) {
    for (const button of document.querySelectorAll(selector)) {
      const icon = document.createElement("span");
      icon.className = "arrow-icon " + direction;
      icon.setAttribute("aria-hidden","true");
      button.replaceChildren(icon);
      button.classList.add("arrow-button");
    }
  }
  for (const link of document.querySelectorAll(".about-social a,.website-details a,.scroll-down")) {
    const down = link.classList.contains("scroll-down");
    const icon = document.createElement("span");
    icon.className = "arrow-icon" + (down ? "" : " arrow-up-right");
    icon.setAttribute("aria-hidden","true");
    const label = down ? "SCROLL DOWN " : link.textContent.replace("↗","").trim() + " ";
    link.replaceChildren(document.createTextNode(label),icon);
  }
});
