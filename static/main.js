const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

// Screen elements
const menuScreen = document.getElementById("menu-screen");
const gameScreen = document.getElementById("game-screen");
const resultsScreen = document.getElementById("results-screen");
const failScreen = document.getElementById("fail-screen");
const mapList = document.getElementById("map-list");
const startBtn = document.getElementById("start-btn");
const backToMenuBtn = document.getElementById("back-to-menu-btn");

// Game UI elements
const scoreEl = document.getElementById("score");
const comboEl = document.getElementById("combo");
const missesEl = document.getElementById("misses");
const restartBtn = document.getElementById("restart-btn");

// Results screen elements
const gradeLetterEl = document.getElementById("grade-letter");
const resultsHitsEl = document.getElementById("results-hits");
const resultsMissesEl = document.getElementById("results-misses");
const resultsAccuracyEl = document.getElementById("results-accuracy");
const resultsScoreEl = document.getElementById("results-score");
const resultsRestartBtn = document.getElementById("results-restart-btn");
const resultsMenuBtn = document.getElementById("results-menu-btn");
const resultsTitleEl = document.getElementById("results-title");
const resultsActionsEl = document.querySelector("#results-screen .results-actions");

// Fail screen elements
const failHitsEl = document.getElementById("fail-hits");
const failMissesEl = document.getElementById("fail-misses");
const failRestartBtn = document.getElementById("fail-restart-btn");
const failMenuBtn = document.getElementById("fail-menu-btn");

// Menu state
let availableMaps = [];
let selectedMapId = null;

// Game constants
const FIELD_WIDTH = canvas.width;
const FIELD_HEIGHT = canvas.height;

const CATCHER_WIDTH = 80;
const CATCHER_HEIGHT = 18;
const CATCHER_Y = FIELD_HEIGHT - 60;
const CATCH_SPEED = 380; // px/s

const FRUIT_RADIUS = 16;
const CATCH_RADIUS_X = (CATCHER_WIDTH / 2) + FRUIT_RADIUS * 0.6;
const CATCH_RADIUS_Y = 30;
const HIT_WINDOW = 150; // ms allowed around t for a valid catch
const MAX_MISSES = 5;

let keys = {
  left: false,
  right: false
};

let mapData = null;
let approachTime = 1000;

let startTime = null;
let running = false;

let catcherX;
let score = 0;
let combo = 0;
let misses = 0;
let hits = 0; // Track hits separately for results
let failed = false;

let activeFruits = [];
let nextObjectIndex = 0;

// Input handling
window.addEventListener("keydown", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = true;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = true;
});

window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
  if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
});

restartBtn.addEventListener("click", () => {
  if (mapData) {
    startGame(mapData);
  }
});

backToMenuBtn.addEventListener("click", () => {
  stopGame();
  showMenu();
});

startBtn.addEventListener("click", () => {
  if (selectedMapId) {
    loadAndStartMap(selectedMapId);
  }
});

resultsRestartBtn.addEventListener("click", () => {
  if (selectedMapId) {
    loadAndStartMap(selectedMapId);
  }
});

resultsMenuBtn.addEventListener("click", () => {
  // Go back to menu but keep last score visible
  running = false;
  showMenu();
});

failRestartBtn.addEventListener("click", () => {
  if (selectedMapId) {
    loadAndStartMap(selectedMapId);
  }
});

failMenuBtn.addEventListener("click", () => {
  stopGame();
  showMenu();
});

async function loadMaps() {
  try {
    const res = await fetch("/api/maps");
    if (!res.ok) {
      console.error("Failed to load maps:", res.status);
      return [];
    }
    const data = await res.json();
    return data;
  } catch (err) {
    console.error("Error loading maps:", err);
    return [];
  }
}

async function loadMap(mapId) {
  const res = await fetch(`/api/map/${mapId}`);
  if (!res.ok) {
    console.error("Failed to load map:", res.status);
    return null;
  }
  const data = await res.json();
  return data;
}

function renderMapList(maps) {
  if (maps.length === 0) {
    mapList.innerHTML = '<div class="loading">No maps found.</div>';
    return;
  }

  mapList.innerHTML = maps.map(map => `
    <div class="map-item" data-map-id="${map.id}">
      <div class="map-info">
        <div class="map-title">${escapeHtml(map.title)}</div>
        <div class="map-meta">${escapeHtml(map.artist)}</div>
      </div>
      <div class="map-difficulty">${escapeHtml(map.difficulty)}</div>
    </div>
  `).join("");

  // Add click handlers
  mapList.querySelectorAll(".map-item").forEach(item => {
    item.addEventListener("click", () => {
      // Remove previous selection
      mapList.querySelectorAll(".map-item").forEach(i => i.classList.remove("selected"));
      // Select this map
      item.classList.add("selected");
      selectedMapId = item.dataset.mapId;
      startBtn.disabled = false;
    });
  });
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function showMenu() {
  menuScreen.classList.remove("hidden");
  gameScreen.classList.add("hidden");
  failScreen.classList.add("hidden");

  // If a map has been played, keep last score visible
  if (hits > 0 || misses > 0 || score > 0) {
    resultsScreen.classList.remove("hidden");
    setResultsMode("lastScore");
  } else {
    resultsScreen.classList.add("hidden");
  }

  selectedMapId = null;
  startBtn.disabled = true;
}

function showGame() {
  menuScreen.classList.add("hidden");
  gameScreen.classList.remove("hidden");
  resultsScreen.classList.add("hidden");
  failScreen.classList.add("hidden");
}

function showResults() {
  gameScreen.classList.add("hidden");
  failScreen.classList.add("hidden");
  resultsScreen.classList.remove("hidden");
  setResultsMode("results");
  calculateAndDisplayResults();
}

function showFail() {
  gameScreen.classList.add("hidden");
  resultsScreen.classList.add("hidden");
  failScreen.classList.remove("hidden");

  // Snapshot stats at the moment of failure
  failHitsEl.textContent = hits;
  failMissesEl.textContent = misses;
}

function setResultsMode(mode) {
  if (mode === "results") {
    resultsTitleEl.textContent = "Results";
    resultsActionsEl.classList.remove("hidden");
  } else if (mode === "lastScore") {
    resultsTitleEl.textContent = "Last Score";
    resultsActionsEl.classList.add("hidden");
  }
}

function stopGame() {
  running = false;
  mapData = null;
  resetState();
}

async function loadAndStartMap(mapId) {
  const map = await loadMap(mapId);
  if (!map) {
    console.error("Failed to load map:", mapId);
    alert("Failed to load map. Please try again.");
    return;
  }
  showGame();
  startGame(map);
}

function resetState() {
  catcherX = FIELD_WIDTH / 2;
  score = 0;
  combo = 0;
  misses = 0;
  hits = 0;
   failed = false;
  activeFruits = [];
  nextObjectIndex = 0;
  updateUI();
}

function updateUI() {
  scoreEl.textContent = score;
  comboEl.textContent = combo;
  missesEl.textContent = misses;
}

function startGame(map) {
  mapData = map;
  approachTime = mapData.approachTime ?? 1000;
  resetState();
  startTime = performance.now();
  running = true;
  lastTimestamp = null;
  requestAnimationFrame(loop);
}

function spawnFruits(nowMs) {
  if (!mapData) return;
  const objects = mapData.objects;

  while (nextObjectIndex < objects.length) {
    const obj = objects[nextObjectIndex];
    const spawnTime = obj.t - approachTime;

    if (nowMs >= spawnTime) {
      const x = obj.x * FIELD_WIDTH;
      activeFruits.push({
        x,
        t: obj.t,
        type: obj.type,
        judged: false,
        result: null // "hit" | "miss"
      });
      nextObjectIndex++;
    } else {
      break;
    }
  }
}

function updateCatcher(dt) {
  let vel = 0;
  if (keys.left) vel -= CATCH_SPEED;
  if (keys.right) vel += CATCH_SPEED;

  catcherX += vel * dt;
  if (catcherX < CATCHER_WIDTH / 2) catcherX = CATCHER_WIDTH / 2;
  if (catcherX > FIELD_WIDTH - CATCHER_WIDTH / 2) {
    catcherX = FIELD_WIDTH - CATCHER_WIDTH / 2;
  }
}

function updateFruits(nowMs) {
  for (const fruit of activeFruits) {
    const spawnTime = fruit.t - approachTime;
    const elapsed = nowMs - spawnTime;
    const p = Math.max(0, Math.min(1, elapsed / approachTime));
    fruit.y = p * (CATCHER_Y - 60) + 40; // 40px top padding

    if (!fruit.judged) {
      const dy = Math.abs(fruit.y - CATCHER_Y);
      const dx = Math.abs(fruit.x - catcherX);

      const timeDiff = Math.abs(nowMs - fruit.t);

      if (dx <= CATCH_RADIUS_X && dy <= CATCH_RADIUS_Y && timeDiff <= HIT_WINDOW) {
        fruit.judged = true;
        fruit.result = "hit";
        onHit();
      } else if (nowMs > fruit.t + HIT_WINDOW) {
        fruit.judged = true;
        fruit.result = "miss";
        onMiss();
      }
    }
  }

  activeFruits = activeFruits.filter(f => {
    // Keep fruit visible for a bit after judgement so you see it fall past / disappear
    return nowMs < f.t + approachTime * 1.2;
  });
}

function onHit() {
  hits += 1;
  combo += 1;
  score += 300 + combo * 5;
  updateUI();
}

function onMiss() {
  misses += 1;
  combo = 0;
  updateUI();

  if (misses >= MAX_MISSES && !failed) {
    failed = true;
    running = false;
    showFail();
  }
}

function drawBackground() {
  const grd = ctx.createLinearGradient(0, 0, 0, FIELD_HEIGHT);
  grd.addColorStop(0, "#111829");
  grd.addColorStop(1, "#060814");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);

  // Catch lane
  ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
  ctx.fillRect(0, CATCHER_Y - 4, FIELD_WIDTH, 40);
}

function drawCatcher() {
  ctx.save();
  ctx.translate(catcherX, CATCHER_Y);

  // Glowing plate
  const grd = ctx.createLinearGradient(
    -CATCHER_WIDTH / 2,
    0,
    CATCHER_WIDTH / 2,
    0
  );
  grd.addColorStop(0, "#ff66aa");
  grd.addColorStop(1, "#66ddff");

  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.roundRect(
    -CATCHER_WIDTH / 2,
    -CATCHER_HEIGHT / 2,
    CATCHER_WIDTH,
    CATCHER_HEIGHT,
    10
  );
  ctx.fill();

  // Highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
  ctx.fillRect(
    -CATCHER_WIDTH / 2 + 8,
    -CATCHER_HEIGHT / 2 + 3,
    CATCHER_WIDTH - 16,
    4
  );

  ctx.restore();
}

function drawFruits(nowMs) {
  for (const fruit of activeFruits) {
    const age = nowMs - (fruit.t - approachTime);
    const scale = 0.9 + 0.1 * Math.sin(age * 0.02);

    ctx.save();
    ctx.translate(fruit.x, fruit.y);
    ctx.scale(scale, scale);

    let color = "#ff66aa";
    if (fruit.result === "hit") {
      color = "#66ffb2";
    } else if (fruit.result === "miss") {
      color = "#ff5555";
    }

    // Fruit body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, FRUIT_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    // Shine
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    ctx.arc(-6, -6, 6, 0, Math.PI * 2);
    ctx.fill();

    // Outline
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
    ctx.stroke();

    ctx.restore();
  }
}

let lastTimestamp = null;

function isMapFinished(nowMs) {
  if (!mapData || mapData.objects.length === 0) return false;
  
  // Check if all objects have been spawned
  if (nextObjectIndex < mapData.objects.length) return false;
  
  // Check if all fruits have been judged and enough time has passed
  const lastObjectTime = mapData.objects[mapData.objects.length - 1].t;
  const timeAfterLastObject = nowMs - lastObjectTime;
  
  // Wait a bit after the last object to ensure all fruits are judged
  return activeFruits.length === 0 && timeAfterLastObject > approachTime * 0.5;
}

function calculateGrade(accuracy) {
  if (accuracy >= 100) return { letter: "SS", class: "grade-ss" };
  if (accuracy >= 95) return { letter: "S", class: "grade-s" };
  if (accuracy >= 90) return { letter: "A", class: "grade-a" };
  if (accuracy >= 75) return { letter: "B", class: "grade-b" };
  if (accuracy >= 60) return { letter: "C", class: "grade-c" };
  if (accuracy >= 50) return { letter: "D", class: "grade-d" };
  return { letter: "F", class: "grade-f" };
}

function calculateAndDisplayResults() {
  const totalObjects = hits + misses;
  const accuracy = totalObjects > 0 ? (hits / totalObjects) * 100 : 0;
  const grade = calculateGrade(accuracy);
  
  // Update results display
  gradeLetterEl.textContent = grade.letter;
  gradeLetterEl.className = `grade-letter ${grade.class}`;
  resultsHitsEl.textContent = hits;
  resultsMissesEl.textContent = misses;
  resultsAccuracyEl.textContent = accuracy.toFixed(2) + "%";
  resultsScoreEl.textContent = score.toLocaleString();
}

function loop(timestamp) {
  if (!running) return;

  if (!lastTimestamp) lastTimestamp = timestamp;
  const dt = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;

  const nowMs = timestamp - startTime;

  // Check if map is finished
  if (isMapFinished(nowMs)) {
    running = false;
    showResults();
    return;
  }

  updateCatcher(dt);
  spawnFruits(nowMs);
  updateFruits(nowMs);

  drawBackground();
  drawCatcher();
  drawFruits(nowMs);

  requestAnimationFrame(loop);
}

(async function init() {
  try {
    // Load and display available maps
    availableMaps = await loadMaps();
    renderMapList(availableMaps);
    
    // Show menu screen (game screen is hidden by default)
    showMenu();
  } catch (err) {
    console.error("Error initializing game:", err);
    mapList.innerHTML = '<div class="loading">Error loading maps. Please refresh the page.</div>';
  }
})();

