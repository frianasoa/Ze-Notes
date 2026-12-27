{
  const main = document.getElementById("content");
  const place = () => decodeURIComponent(location.hash.slice(1));

  // The guide was on the front page until v2.0.0: links to its sections, in the README and elsewhere, still arrive here.
  const moved = () => {
    if (main.dataset.guide && place() && !document.getElementById(place())) {
      location.replace(main.dataset.guide + location.hash);
    }
  };
  moved();
  addEventListener("hashchange", moved);

  const menu = document.querySelector(".menu details");
  if (menu) {
    const narrow = matchMedia("(max-width: 960px)");
    const fold = () => (menu.open = !narrow.matches);
    fold();
    narrow.addEventListener("change", fold);
    menu.addEventListener("click", (event) => {
      if (event.target.closest("a") && narrow.matches) {
        menu.open = false;
      }
    });

    // Each section of the guide: its line in the menu, and its text for the search.
    const sections = [...main.querySelectorAll("h3")].map((heading) => {
      let text = heading.textContent;
      for (let next = heading.nextElementSibling; next && !/^H[23]$/.test(next.tagName); next = next.nextElementSibling) {
        text += " " + next.textContent;
      }
      const link = menu.querySelector(`a[href="#${CSS.escape(heading.id)}"]`) || menu.querySelector(`a[href="#${encodeURIComponent(heading.id)}"]`);
      return { heading, link, text: text.toLowerCase() };
    });

    const find = document.getElementById("find");
    find.addEventListener("input", () => {
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
      let found = 0;
      for (const section of sections) {
        const shown = words.every((word) => section.text.includes(word));
        section.link.parentElement.hidden = !shown;
        found += shown;
      }
      for (const part of menu.querySelectorAll(":scope > ul > li")) {
        part.hidden = !part.querySelector("li:not([hidden])");
      }
      document.getElementById("none").hidden = found > 0;
    });

    // The section being read is marked in the menu.
    let here = null;
    const mark = () => {
      const now = sections.filter((section) => section.heading.getBoundingClientRect().top < 160).pop();
      if (now === here) {
        return;
      }
      here?.link.classList.remove("here");
      here = now;
      here?.link.classList.add("here");
      if (here && !narrow.matches && !menu.contains(document.activeElement)) {
        const line = here.link.getBoundingClientRect();
        const box = menu.getBoundingClientRect();
        if (line.top < box.top || line.bottom > box.bottom) {
          menu.scrollTop += line.top - box.top - box.height / 2;
        }
      }
    };
    mark();
    addEventListener("scroll", mark, { passive: true });
  }
}
