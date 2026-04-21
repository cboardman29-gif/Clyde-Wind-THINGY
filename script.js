const canvas = document.querySelector("#turbine");
const ctx = canvas.getContext("2d");
const form = document.querySelector("#blade-form");
const tabs = [...document.querySelectorAll(".tab")];
const wind = document.querySelector("#wind");
const density = document.querySelector("#density");
const load = document.querySelector("#load");
const statusPill = document.querySelector("#status-pill");

const readouts = {
  rpm: document.querySelector("#rpm"),
  power: document.querySelector("#power"),
  efficiency: document.querySelector("#efficiency"),
  vibration: document.querySelector("#vibration"),
  balance: document.querySelector("#balance"),
};

const outputs = {
  wind: document.querySelector("#wind-output"),
  density: document.querySelector("#density-output"),
  load: document.querySelector("#load-output"),
};

const defaults = [
  { length: 82, rootWidth: 18, tipWidth: 6, pitch: 12, curve: 18, sweep: 9, thickness: 48, roughness: 12, weight: 44, color: "#42d48a" },
  { length: 82, rootWidth: 18, tipWidth: 6, pitch: 12, curve: 18, sweep: 9, thickness: 48, roughness: 12, weight: 44, color: "#54b8ff" },
  { length: 82, rootWidth: 18, tipWidth: 6, pitch: 12, curve: 18, sweep: 9, thickness: 48, roughness: 12, weight: 44, color: "#ffbf5a" },
];

let blades = structuredClone(defaults);
let selectedBlade = 0;
let running = false;
let angle = -Math.PI / 2;
let displayedRpm = 0;
let lastTime = performance.now();

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function bladeScore(blade) {
  const lengthScore = 1 - Math.abs(blade.length - 86) / 90;
  const pitchScore = 1 - Math.abs(blade.pitch - 14) / 32;
  const widthRatio = blade.tipWidth / blade.rootWidth;
  const taperScore = 1 - Math.abs(widthRatio - 0.34) / 0.55;
  const curveScore = 1 - Math.abs(blade.curve - 16) / 70;
  const roughLoss = blade.roughness / 110;
  const thickLoss = Math.abs(blade.thickness - 42) / 155;
  return clamp((lengthScore * 0.2) + (pitchScore * 0.26) + (taperScore * 0.2) + (curveScore * 0.18) + 0.22 - roughLoss - thickLoss, 0.05, 0.62);
}

function massOf(blade) {
  const area = blade.length * (blade.rootWidth + blade.tipWidth) * 0.5;
  return area * (0.35 + blade.thickness / 130) * (0.35 + blade.weight / 95);
}

function calculate() {
  const speed = Number(wind.value);
  const rho = Number(density.value);
  const generatorLoad = Number(load.value) / 100;
  const radius = blades.reduce((sum, blade) => sum + blade.length, 0) / blades.length / 10;
  const sweptArea = Math.PI * radius * radius;
  const cp = blades.reduce((sum, blade) => sum + bladeScore(blade), 0) / blades.length;
  const massValues = blades.map(massOf);
  const massAvg = massValues.reduce((sum, mass) => sum + mass, 0) / massValues.length;
  const massSpread = massValues.reduce((sum, mass) => sum + Math.abs(mass - massAvg), 0) / massAvg / massValues.length;
  const geometrySpread = blades.reduce((sum, blade) => sum + Math.abs(blade.length - radius * 10), 0) / 180;
  const pitchSpread = Math.max(...blades.map((b) => b.pitch)) - Math.min(...blades.map((b) => b.pitch));
  const balance = clamp(100 - massSpread * 210 - geometrySpread * 85 - pitchSpread * 1.8, 0, 100);
  const loadMatch = 1 - Math.abs(generatorLoad - 0.58) * 0.7;
  const efficiency = clamp(cp * loadMatch * (balance / 100) * 100, 1, 59);
  const power = 0.5 * rho * sweptArea * Math.pow(speed, 3) * (efficiency / 100);
  const rpm = clamp((speed / Math.max(radius, 1)) * 92 * (0.72 + cp) * (1.18 - generatorLoad * 0.42), 0, 920);
  const torque = power / Math.max((rpm * Math.PI * 2) / 60, 0.1);
  const vibration = clamp((100 - balance) / 18 + rpm / 1400 + massSpread * 3, 0, 9.99);

  return { rpm, power, efficiency, vibration, balance, torque };
}

function updateLabels() {
  outputs.wind.textContent = `${Number(wind.value).toFixed(1).replace(".0", "")} m/s`;
  outputs.density.textContent = `${Number(density.value).toFixed(3)} kg/m3`;
  outputs.load.textContent = `${load.value}%`;

  const blade = blades[selectedBlade];
  for (const input of form.elements) {
    if (!input.name) continue;
    input.value = blade[input.name];
  }

  for (const [key, output] of [...form.querySelectorAll("output[data-for]")].map((el) => [el.dataset.for, el])) {
    const value = blade[key];
    output.textContent = key === "pitch" ? `${value} deg` : ["thickness", "roughness", "weight"].includes(key) ? `${value}%` : value;
  }
}

function updateReadouts(results) {
  readouts.rpm.textContent = Math.round(displayedRpm);
  readouts.power.textContent = results.power > 1000 ? `${(results.power / 1000).toFixed(1)} kW` : `${Math.round(results.power)} W`;
  readouts.efficiency.textContent = `${results.efficiency.toFixed(1)}%`;
  readouts.vibration.textContent = results.vibration.toFixed(2);
  readouts.balance.textContent = Math.round(results.balance);
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawBlade(blade, rotation, centerX, centerY, scale) {
  const length = blade.length * scale;
  const root = blade.rootWidth * scale;
  const tip = blade.tipWidth * scale;
  const curve = blade.curve * scale;
  const sweep = blade.sweep * scale;
  const pitchOffset = blade.pitch * 0.12 * scale;
  const roughAlpha = 0.08 + blade.roughness / 300;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(root * 0.18, -root * 0.5);
  ctx.bezierCurveTo(length * 0.36, -root * 0.62 - curve, length * 0.75, -tip * 0.8 - curve * 0.4 + sweep, length, -tip * 0.45 + sweep);
  ctx.quadraticCurveTo(length + pitchOffset, 0, length, tip * 0.45 + sweep);
  ctx.bezierCurveTo(length * 0.75, tip * 0.85 + curve * 0.18 + sweep, length * 0.35, root * 0.58 + curve * 0.18, root * 0.18, root * 0.5);
  ctx.closePath();

  const gradient = ctx.createLinearGradient(0, -root, length, tip);
  gradient.addColorStop(0, "#f7fbfb");
  gradient.addColorStop(0.32, blade.color);
  gradient.addColorStop(1, "#0e1518");
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.lineWidth = Math.max(1, blade.thickness / 25);
  ctx.strokeStyle = "rgba(255,255,255,0.62)";
  ctx.stroke();

  ctx.globalAlpha = roughAlpha;
  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < 9; i++) {
    const x = length * (0.18 + i * 0.08);
    ctx.beginPath();
    ctx.moveTo(x, -root * 0.22);
    ctx.lineTo(x + length * 0.06, tip * 0.22);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTower(width, height, centerX, centerY) {
  const baseY = height + 50;
  ctx.fillStyle = "#0a0e10";
  ctx.beginPath();
  ctx.moveTo(centerX - 34, baseY);
  ctx.lineTo(centerX - 12, centerY + 30);
  ctx.lineTo(centerX + 12, centerY + 30);
  ctx.lineTo(centerX + 34, baseY);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 21, baseY - 90);
  ctx.lineTo(centerX + 18, centerY + 120);
  ctx.moveTo(centerX + 21, baseY - 90);
  ctx.lineTo(centerX - 18, centerY + 120);
  ctx.stroke();
}

function draw() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const centerX = width * 0.52;
  const centerY = height * 0.47;
  const maxBlade = Math.max(...blades.map((blade) => blade.length));
  const scale = Math.min(width, height) / (maxBlade * 2.75);
  const results = calculate();

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#11181d";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "rgba(66, 212, 138, 0.08)";
  ctx.beginPath();
  ctx.arc(centerX, centerY, maxBlade * scale * 1.16, 0, Math.PI * 2);
  ctx.fill();

  drawTower(width, height, centerX, centerY);

  const wobble = running ? Math.sin(performance.now() / 75) * results.vibration * 0.35 : 0;
  blades.forEach((blade, index) => {
    drawBlade(blade, angle + index * (Math.PI * 2 / 3) + wobble * 0.002, centerX, centerY, scale);
  });

  ctx.fillStyle = "#dfe9e9";
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, 26, 23, angle * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#141c20";
  ctx.beginPath();
  ctx.arc(centerX, centerY, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.beginPath();
  ctx.ellipse(centerX + 28, centerY + 2, 98, 38, 0, 0, Math.PI * 2);
  ctx.fill();
}

function tick(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  const results = calculate();
  const targetRpm = running ? results.rpm : 0;
  displayedRpm += (targetRpm - displayedRpm) * Math.min(1, dt * 2.6);
  angle += (displayedRpm * Math.PI * 2 / 60) * dt;
  updateReadouts(results);
  draw();
  requestAnimationFrame(tick);
}

function selectBlade(index) {
  selectedBlade = index;
  tabs.forEach((tab) => tab.classList.toggle("active", Number(tab.dataset.blade) === index));
  updateLabels();
}

function applyPreset(name) {
  const presets = {
    fast: { length: 92, rootWidth: 16, tipWidth: 4, pitch: 16, curve: 15, sweep: 17, thickness: 34, roughness: 6, weight: 31 },
    torque: { length: 76, rootWidth: 27, tipWidth: 10, pitch: 20, curve: 24, sweep: 4, thickness: 66, roughness: 10, weight: 70 },
    storm: { length: 59, rootWidth: 20, tipWidth: 7, pitch: 7, curve: 9, sweep: -7, thickness: 58, roughness: 22, weight: 52 },
  };
  const colors = ["#42d48a", "#54b8ff", "#ffbf5a"];
  blades = blades.map((blade, index) => ({ ...blade, ...presets[name], color: colors[index] }));
  updateLabels();
}

form.addEventListener("input", (event) => {
  const input = event.target;
  if (!input.name) return;
  const value = input.type === "color" ? input.value : Number(input.value);
  blades[selectedBlade][input.name] = value;
  updateLabels();
});

document.querySelector("#test-toggle").addEventListener("click", () => {
  running = !running;
  document.querySelector("#test-toggle").textContent = running ? "Stop Test" : "Run Test";
  statusPill.textContent = running ? "running" : "idle";
  statusPill.classList.toggle("running", running);
});

document.querySelector("#reset").addEventListener("click", () => {
  blades = structuredClone(defaults);
  wind.value = 11;
  density.value = 1.225;
  load.value = 55;
  updateLabels();
});

document.querySelector("#copy-all").addEventListener("click", () => {
  const source = { ...blades[selectedBlade] };
  blades = blades.map((blade) => ({ ...source, color: blade.color }));
  updateLabels();
});

document.querySelector("#randomize").addEventListener("click", () => {
  const blade = blades[selectedBlade];
  blade.length = Math.round(45 + Math.random() * 65);
  blade.rootWidth = Math.round(10 + Math.random() * 19);
  blade.tipWidth = Math.round(3 + Math.random() * 13);
  blade.pitch = Math.round(-1 + Math.random() * 29);
  blade.curve = Math.round(-18 + Math.random() * 54);
  blade.sweep = Math.round(-18 + Math.random() * 42);
  blade.thickness = Math.round(18 + Math.random() * 72);
  blade.roughness = Math.round(Math.random() * 55);
  blade.weight = Math.round(18 + Math.random() * 76);
  updateLabels();
});

document.querySelectorAll("[data-preset]").forEach((button) => {
  button.addEventListener("click", () => applyPreset(button.dataset.preset));
});

tabs.forEach((tab) => tab.addEventListener("click", () => selectBlade(Number(tab.dataset.blade))));
[wind, density, load].forEach((input) => input.addEventListener("input", updateLabels));
window.addEventListener("resize", resizeCanvas);

resizeCanvas();
updateLabels();
requestAnimationFrame(tick);
