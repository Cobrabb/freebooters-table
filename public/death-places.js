export function suggestPlaces(input, picker) {
  input.placeholder = picker ? "Or type a location" : "Choose a map location or type anywhere";
  const list = picker || document.createElement("datalist");
  if (picker) {
    picker.append(new Option("Map location…", ""));
    picker.onchange = () => {
      if (picker.value) input.value = picker.value;
      picker.value = "";
    };
  } else {
    list.id = "places-" + Math.random().toString(36).slice(2);
    input.setAttribute("list", list.id);
  }
  fetch("/api/map/places").then(response => response.ok ? response.json() : null)
    .then(names => {
      if (!names?.length || !input.isConnected) return;
      for (const name of [...new Set(names)].sort((a, b) => a.localeCompare(b))) {
        list.append(new Option(name, name));
      }
      if (picker) picker.hidden = false;
      else input.after(list);
    }).catch(() => {}); // Free text still works offline.
}
