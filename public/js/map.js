// mapData is set by views/listings/show.ejs: { coords: [lng, lat], title, location }
const [lng, lat] = mapData.coords;
const map = L.map('map', { scrollWheelZoom: false }).setView([lat, lng], 13);

L.tileLayer('https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=N6DyApA3NciVe9cOKwMP', {
  attribution: '&copy; MapTiler & OpenStreetMap contributors',
  tileSize: 512,
  zoomOffset: -1
}).addTo(map);

// Build the popup as text, not HTML, so a listing title can't inject code.
const popup = document.createElement('div');
const title = document.createElement('strong');
title.textContent = mapData.title;
popup.append(title, document.createElement('br'), mapData.location);

L.marker([lat, lng])
  .addTo(map)
  .bindPopup(popup)
  .openPopup();
