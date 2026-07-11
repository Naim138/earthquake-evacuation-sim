import { Simulation } from './simulation.js';
import { Renderer3D } from './renderer.js';
import { SeismographChart, EvacuationChart } from './chart.js';

// Instantiate Core Objects
const sim = new Simulation();
const viewportContainer = document.getElementById('viewport3d');
const renderer = new Renderer3D(viewportContainer);

// Charts
const seismoChart = new SeismographChart('seismoChart');
const evacChart = new EvacuationChart('evacChart');

// State control
let isPlaying = false;
let simSpeed = 1.0;
let lastTime = performance.now();
let simAccumulator = 0.0;
let chartUpdateTimer = 0.0;

// UI DOM references
const startPauseBtn = document.getElementById('startPauseBtn');
const resetBtn = document.getElementById('resetBtn');
const speedSelect = document.getElementById('speedSelect');
const triggerQuakeBtn = document.getElementById('triggerQuakeBtn');
const quakeIndicator = document.getElementById('quakeIndicator');

// Camera button references
const view3DBtn = document.getElementById('view3D');
const viewSideBtn = document.getElementById('viewSide');
const viewTopBtn = document.getElementById('viewTop');

// Parameter inputs
const agentCountSlider = document.getElementById('agentCountSlider');
const agentCountVal = document.getElementById('agentCountVal');
const maxVelSlider = document.getElementById('maxVelSlider');
const maxVelVal = document.getElementById('maxVelVal');
const agentRadiusSlider = document.getElementById('agentRadiusSlider');
const agentRadiusVal = document.getElementById('agentRadiusVal');
const socialRepSlider = document.getElementById('socialRepSlider');
const socialRepVal = document.getElementById('socialRepVal');
const wallRepSlider = document.getElementById('wallRepSlider');
const wallRepVal = document.getElementById('wallRepVal');

// Earthquake inputs
const quakePeakSlider = document.getElementById('quakePeakSlider');
const quakePeakVal = document.getElementById('quakePeakVal');
const quakeDecaySlider = document.getElementById('quakeDecaySlider');
const quakeDecayVal = document.getElementById('quakeDecayVal');
const quakeFreqSlider = document.getElementById('quakeFreqSlider');
const quakeFreqVal = document.getElementById('quakeFreqVal');

// Telemetry & Metrics DOM
const hudTime = document.getElementById('hudTime');
const hudEvacuated = document.getElementById('hudEvacuated');
const hudAvgPanic = document.getElementById('hudAvgPanic');
const hudFloor2 = document.getElementById('hudFloor2');
const hudFloor1 = document.getElementById('hudFloor1');
const hudFloor0 = document.getElementById('hudFloor0');

const metricAvgTime = document.getElementById('metricAvgTime');
const metricMaxShake = document.getElementById('metricMaxShake');
const metricTrappedCount = document.getElementById('metricTrappedCount');

// Initialize app
function init() {
  // 1. Initial 3D load
  renderer.init(sim);
  
  // Set default view3D button as active
  setActiveViewButton(view3DBtn);

  // Hide loader
  const loadingOverlay = document.getElementById('loadingOverlay');
  if (loadingOverlay) {
    loadingOverlay.style.opacity = '0';
    setTimeout(() => {
      loadingOverlay.style.display = 'none';
    }, 400);
  }

  // 2. Clear charts
  resetCharts();
  updateTelemetry(0.0);

  // 3. Bind UI listeners
  bindControls();

  // 4. Start loop
  requestAnimationFrame(animationLoop);
}

// Set visual highlight on camera view selections
function setActiveViewButton(activeBtn) {
  [view3DBtn, viewSideBtn, viewTopBtn].forEach(btn => {
    btn.classList.remove('active');
  });
  activeBtn.classList.add('active');
}

// Bind UI actions
function bindControls() {
  // Play/Pause button
  startPauseBtn.addEventListener('click', () => {
    isPlaying = !isPlaying;
    if (isPlaying) {
      startPauseBtn.textContent = 'Pause Simulation';
      startPauseBtn.classList.remove('btn-primary');
      startPauseBtn.style.background = 'linear-gradient(135deg, #10b981 0%, #16a34a 100%)'; // turns green when playing
    } else {
      startPauseBtn.textContent = 'Start Simulation';
      startPauseBtn.style.background = '';
      startPauseBtn.classList.add('btn-primary');
    }
  });

  // Reset button
  resetBtn.addEventListener('click', () => {
    resetSimulation();
  });

  // Simulation speed selector
  speedSelect.addEventListener('change', (e) => {
    simSpeed = parseFloat(e.target.value);
  });

  // Trigger Earthquake
  triggerQuakeBtn.addEventListener('click', () => {
    sim.triggerEarthquake();
    quakeIndicator.classList.add('active');
    quakeIndicator.querySelector('.indicator-text').textContent = 'Seismic Activity: EARTHQUAKE';
  });

  // Camera Views
  view3DBtn.addEventListener('click', () => {
    renderer.camera.position.set(sim.W * 0.65, 30, sim.H * 1.35);
    renderer.controls.target.set(sim.W / 2, 4, sim.H / 2);
    renderer.controls.update();
    setActiveViewButton(view3DBtn);
  });

  viewSideBtn.addEventListener('click', () => {
    renderer.camera.position.set(sim.W / 2, 6, sim.H * 1.55);
    renderer.controls.target.set(sim.W / 2, 4, sim.H / 2);
    renderer.controls.update();
    setActiveViewButton(viewSideBtn);
  });

  viewTopBtn.addEventListener('click', () => {
    renderer.camera.position.set(sim.W / 2, 45, sim.H / 2);
    renderer.controls.target.set(sim.W / 2, 0, sim.H / 2);
    renderer.controls.update();
    setActiveViewButton(viewTopBtn);
  });

  // Physics Parameter Sliders
  setupSlider(agentCountSlider, agentCountVal, (val) => {
    sim.nAgents = parseInt(val);
    resetSimulation();
  });

  setupSlider(maxVelSlider, maxVelVal, (val) => {
    sim.vMax = parseFloat(val);
  });

  setupSlider(agentRadiusSlider, agentRadiusVal, (val) => {
    sim.agentR = parseFloat(val);
    resetSimulation();
  });

  setupSlider(socialRepSlider, socialRepVal, (val) => {
    sim.aAgent = parseFloat(val);
  });

  setupSlider(wallRepSlider, wallRepVal, (val) => {
    sim.aWall = parseFloat(val);
  });

  // Earthquake Parameter Sliders
  setupSlider(quakePeakSlider, quakePeakVal, (val) => {
    sim.quakePeakA = parseFloat(val);
  });

  setupSlider(quakeDecaySlider, quakeDecayVal, (val) => {
    sim.quakeDecay = parseFloat(val);
  });

  setupSlider(quakeFreqSlider, quakeFreqVal, (val) => {
    sim.quakeFreq = parseFloat(val);
  });

  // Handle window resizing
  window.addEventListener('resize', () => {
    renderer.resize();
  });
}

function setupSlider(slider, labelEl, callback) {
  slider.addEventListener('input', (e) => {
    const val = e.target.value;
    labelEl.textContent = val;
    callback(val);
  });
}

function resetSimulation() {
  isPlaying = false;
  startPauseBtn.textContent = 'Start Simulation';
  startPauseBtn.style.background = '';
  startPauseBtn.classList.add('btn-primary');
  
  sim.reset();
  renderer.buildRoom(sim);
  resetCharts();
  updateTelemetry(0.0);

  quakeIndicator.classList.remove('active');
  quakeIndicator.querySelector('.indicator-text').textContent = 'Seismic Activity: Stable';
}

function resetCharts() {
  seismoChart.reset();
  
  evacChart.reset();
  evacChart.setMaxAgents(sim.nAgents);
  evacChart.setMaxTime(60.0); // matches T_TOTAL
  
  seismoChart.draw();
  evacChart.draw();
}

function updateTelemetry(quakeIntensity) {
  const total = sim.nAgents;
  const evacuated = sim.agents.filter(a => a.evacuated).length;
  const activeCount = total - evacuated;

  // 1. Saved/Evacuated stats
  hudTime.textContent = sim.time.toFixed(1) + 's';
  hudEvacuated.textContent = `${evacuated} / ${total}`;

  // Average Panic % of active agents inside
  let totalPanic = 0.0;
  sim.agents.forEach(a => {
    if (!a.evacuated) totalPanic += a.panic;
  });
  const avgPanic = activeCount > 0 ? (totalPanic / activeCount) * 100 : 0;
  hudAvgPanic.textContent = avgPanic.toFixed(0) + '%';

  // 2. Floor Occupancy Counts
  let f2Count = 0, f1Count = 0, f0Count = 0;
  sim.agents.forEach(a => {
    if (a.evacuated) return;
    // height segments
    if (a.z > 6.0) f2Count++;
    else if (a.z > 2.0 && a.z <= 6.0) f1Count++;
    else f0Count++;
  });

  hudFloor2.textContent = f2Count;
  hudFloor1.textContent = f1Count;
  hudFloor0.textContent = f0Count;

  // 3. Telemetry metrics cards
  const evacTimes = sim.agents.filter(a => a.evacuated && a.evacTime !== null).map(a => a.evacTime);
  if (evacTimes.length > 0) {
    const sum = evacTimes.reduce((acc, t) => acc + t, 0);
    metricAvgTime.textContent = (sum / evacTimes.length).toFixed(1) + 's';
  } else {
    metricAvgTime.textContent = '-';
  }

  // Max Shake Gs
  metricMaxShake.textContent = (sim.maxShakeIntensity / 9.8).toFixed(2) + ' g';
  metricTrappedCount.textContent = activeCount;

  // 4. Reset seismograph indicator if earthquake decays completely
  if (sim.quakeStartTime !== null && quakeIntensity < 0.01) {
    quakeIndicator.classList.remove('active');
    quakeIndicator.querySelector('.indicator-text').textContent = 'Seismic Activity: Stable';
  }
}

// Orchestrate physics ticks and renders
function animationLoop(timeMs) {
  requestAnimationFrame(animationLoop);

  const dtReal = (timeMs - lastTime) / 1000;
  lastTime = timeMs;

  let currentQuake = 0.0;

  if (isPlaying) {
    const dtLimited = Math.min(dtReal, 0.1);
    simAccumulator += dtLimited * simSpeed;

    while (simAccumulator >= sim.dt) {
      currentQuake = sim.step();
      simAccumulator -= sim.dt;

      // Seismology chart feed
      seismoChart.push(currentQuake);

      // Thinned chart updates (every 0.25 seconds of sim time)
      chartUpdateTimer += sim.dt;
      if (chartUpdateTimer >= 0.25) {
        chartUpdateTimer = 0.0;
        const evacCount = sim.agents.filter(a => a.evacuated).length;
        evacChart.push(sim.time, evacCount);
      }
    }

    // Update panel digits
    updateTelemetry(currentQuake);
  } else {
    // idle seismograph baseline
    seismoChart.push(0.0);
  }

  // Render Three.js viewport
  renderer.update(sim, currentQuake);

  // Redraw Canvas charts
  seismoChart.draw();
  evacChart.draw();
}

// Bootstrapping
window.addEventListener('DOMContentLoaded', () => {
  sim.reset();
  init();
});
