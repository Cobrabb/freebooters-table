export function suggestPlaces(input, picker) {
  input.placeholder = "Type a location";
  let id;
  input.addEventListener("input", () => { id = undefined; });
  picker.append(new Option("Map location…", ""));
  picker.onchange = () => {
    if (!picker.value) return;
    id = Number(picker.value);
    input.value = picker.selectedOptions[0].dataset.name;
    picker.value = "";
  };
  fetch("/api/map/locations").then(response => response.ok ? response.json() : null)
    .then(places => {
      if (!places?.length || !input.isConnected) return;
      const counts = new Map();
      for (const { name } of places) counts.set(name, (counts.get(name) || 0) + 1);
      for (const { name, id } of places.sort((a, b) => a.name.localeCompare(b.name))) {
        const option = new Option(counts.get(name) > 1 ? name + " (#" + id + ")" : name, String(id));
        option.dataset.name = name;
        picker.append(option);
      }
      picker.hidden = false;
    }).catch(() => {}); // Free text still works offline.
  return () => id;
}
