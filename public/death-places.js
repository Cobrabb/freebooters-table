export function suggestPlaces(input) {
  input.placeholder = "Choose a map location or type anywhere";
  const list = document.createElement("datalist");
  list.id = "places-" + Math.random().toString(36).slice(2);
  input.setAttribute("list", list.id);
  fetch("/api/map/places").then(response => response.ok ? response.json() : null)
    .then(names => {
      if (!names || !input.isConnected) return;
      for (const name of [...new Set(names)].sort((a, b) => a.localeCompare(b))) {
        list.append(new Option(name, name));
      }
      input.after(list);
    }).catch(() => {}); // Free text still works offline.
}
