const root = document.documentElement;
const viewport = document.getElementById('viewport');
const theme = document.getElementById('theme');

function applySettings() {
  root.dataset.theme = theme.value;
  root.style.setProperty('--viewport', viewport.value === 'auto' ? '1024px' : viewport.value);
}

viewport.addEventListener('change', applySettings);
theme.addEventListener('change', applySettings);
applySettings();
