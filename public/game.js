const canvas = document.getElementById("gameBoard");
const ctx = canvas.getContext("2d");
const socket = io();

// Animation variables
let animationId = null;
let animationTime = 0;
let ripples = []; // Array to store active ripples

// App colors
const appColors = {
  gold: "#ffd700",
  slate: "#0f1419",
  darkSlate: "#34495e",
};

// Colors for players
const playerColors = [
  "#f44949", // Red
  "#5f27cd", // Purple
  "#4ecdc4", // Teal
  "#ef6add", // Pink
  "#feca57", // Yellow
  "#119b33", // Green
  "#2654eb", // Blue
  "#f27a1f", // Orange
  "#f79c9c", // Light Red
  "#9174c9", // Light Purple
  "#98d1cd", // Light Teal
  "#e3a9db", // Light Pink
  "#f8dc9e", // Light Yellow
  "#8cc59a", // Light Green
  "#a5b3e2", // Light Blue
  "#d1a17c", // Light Orange
];

// Simplified tiling animation using existing canvas
function drawTilingAnimation() {
  const time = animationTime * 0.0003; // Much slower animation

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // White background
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Save context and apply rotation/scale transform
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(0.15 + time * 0.07); // Static rotation + slow spin (1 revolution per 90 seconds)
  ctx.scale(1.6, 1.6); // Larger scale for more overflow
  ctx.translate(-canvas.width / 2, -canvas.height / 2);

  const tileSize = 40;
  const cols = Math.ceil(canvas.width / tileSize) + 4; // More extra tiles
  const rows = Math.ceil(canvas.height / tileSize) + 4;

  for (let x = -2; x < cols; x++) {
    // Start further back for overflow
    for (let y = -2; y < rows; y++) {
      const xPos = x * tileSize;
      const yPos = y * tileSize;

      // Wave effect - horizontal wave with uneven timing and row variation
      const rowSpeed = 1 + (y % 5) * 0.3; // Different speeds per row
      const rowOffset = y * 0.7; // Different start positions per row
      let waveOffset =
        Math.sin(time * 2 * rowSpeed + x * 0.3 + y * 0.1 + rowOffset) * 0.5 +
        0.5;

      const centerX = xPos + tileSize / 2;
      const centerY = yPos + tileSize / 2;

      // Apply ripple effects to wave
      ripples.forEach((ripple) => {
        // Transform ripple position to match tile coordinate system
        // Inverse of the canvas transform: translate, rotate, scale
        const canvasCenterX = canvas.width / 2;
        const canvasCenterY = canvas.height / 2;

        // Translate to origin
        let rippleX = ripple.x - canvasCenterX;
        let rippleY = ripple.y - canvasCenterY;

        // Inverse scale (divide by 1.6)
        rippleX /= 1.6;
        rippleY /= 1.6;

        // Inverse rotation
        const rotation = -(0.15 + time * 0.07);
        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);
        const transformedX = rippleX * cos - rippleY * sin;
        const transformedY = rippleX * sin + rippleY * cos;

        // Translate back
        const finalRippleX = transformedX + canvasCenterX;
        const finalRippleY = transformedY + canvasCenterY;

        const distance = Math.sqrt(
          (centerX - finalRippleX) ** 2 + (centerY - finalRippleY) ** 2
        );
        if (distance < ripple.radius + 30) {
          const influence = Math.max(0, 1 - distance / (ripple.radius + 30));
          const rippleEffect = influence * ripple.opacity * 2.0;
          waveOffset = Math.min(1, waveOffset + rippleEffect);
        }
      });

      const scale = 0.4 + waveOffset * 0.6; // Larger min (0.4), max (1.0)
      const scaledSize = tileSize * scale;

      // Color fading effect for some tiles
      const colorPhase = Math.sin(time * 0.8 + x * 0.2 + y * 0.15) * 0.5 + 0.5;
      const shouldFade = (x + y * 3) % 5 === 0; // More tiles fade (was % 7)
      const shouldBePlayerColor = (x * 2 + y) % 6 === 0; // More player color tiles (every 6th)

      let tileColor = appColors.slate; // Default dark slate
      let hasRippleShimmer = false;
      let shimmerIntensity = 0;

      // Check for ripple shimmer effect
      ripples.forEach((ripple) => {
        // Transform ripple position to match tile coordinate system
        const canvasCenterX = canvas.width / 2;
        const canvasCenterY = canvas.height / 2;

        let rippleX = ripple.x - canvasCenterX;
        let rippleY = ripple.y - canvasCenterY;

        rippleX /= 1.6;
        rippleY /= 1.6;

        const rotation = -(0.15 + time * 0.07);
        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);
        const transformedX = rippleX * cos - rippleY * sin;
        const transformedY = rippleX * sin + rippleY * cos;

        const finalRippleX = transformedX + canvasCenterX;
        const finalRippleY = transformedY + canvasCenterY;

        const distance = Math.sqrt(
          (centerX - finalRippleX) ** 2 + (centerY - finalRippleY) ** 2
        );
        if (distance < ripple.radius + 20) {
          // Tighter area for shimmer
          const influence = Math.max(0, 1 - distance / (ripple.radius + 20));
          const currentShimmer = influence * ripple.opacity;
          if (currentShimmer > shimmerIntensity) {
            shimmerIntensity = currentShimmer;
            hasRippleShimmer = true;
          }
        }
      });

      if (hasRippleShimmer && shimmerIntensity > 0.1) {
        // Apply shimmer effect - blend with white
        const whiteRGB = [200, 200, 200]; // White
        const slateRGB = [15, 20, 25]; // #0f1419

        const r = Math.round(
          slateRGB[0] + (whiteRGB[0] - slateRGB[0]) * shimmerIntensity * 0.8
        );
        const g = Math.round(
          slateRGB[1] + (whiteRGB[1] - slateRGB[1]) * shimmerIntensity * 0.8
        );
        const b = Math.round(
          slateRGB[2] + (whiteRGB[2] - slateRGB[2]) * shimmerIntensity * 0.8
        );

        tileColor = `rgb(${r}, ${g}, ${b})`;
      } else if (shouldBePlayerColor && waveOffset > 0.6) {
        // Random player color tiles when wave is high
        const colorIndex = (x + y * 2) % playerColors.length;
        const playerColor = playerColors[colorIndex];
        if (playerColor) {
          tileColor = playerColor;
        }
      } else if (shouldFade && colorPhase > 0.7) {
        // Fading to player color
        const colorIndex = (x + y) % playerColors.length;
        const fadeAmount = (colorPhase - 0.7) / 0.3; // 0 to 1
        const playerColor = playerColors[colorIndex];

        // Safety check for valid player color
        if (playerColor && playerColor.startsWith("#")) {
          // Interpolate between slate and player color
          const slateRGB = [15, 20, 25]; // #0f1419
          const playerRGB = [
            parseInt(playerColor.slice(1, 3), 16),
            parseInt(playerColor.slice(3, 5), 16),
            parseInt(playerColor.slice(5, 7), 16),
          ];

          const r = Math.round(
            slateRGB[0] + (playerRGB[0] - slateRGB[0]) * fadeAmount
          );
          const g = Math.round(
            slateRGB[1] + (playerRGB[1] - slateRGB[1]) * fadeAmount
          );
          const b = Math.round(
            slateRGB[2] + (playerRGB[2] - slateRGB[2]) * fadeAmount
          );

          tileColor = `rgb(${r}, ${g}, ${b})`;
        }
      }

      // Subtle lighter slate gradient for high wave peaks
      if (waveOffset > 0.75) {
        const lightness = (waveOffset - 0.75) / 0.25; // 0 to 1
        const centerLightness = Math.max(
          0,
          1 - Math.abs(waveOffset - 0.875) / 0.125
        ); // Peak at 0.875
        const finalLightness = lightness * 0.4 + centerLightness * 0.3; // Subtle effect

        const baseRGB = [15, 20, 25]; // #0f1419
        const r = Math.round(baseRGB[0] + (120 - baseRGB[0]) * finalLightness);
        const g = Math.round(baseRGB[1] + (140 - baseRGB[1]) * finalLightness);
        const b = Math.round(baseRGB[2] + (160 - baseRGB[2]) * finalLightness);

        tileColor = `rgb(${r}, ${g}, ${b})`;
      }

      ctx.fillStyle = tileColor;
      ctx.fillRect(
        centerX - scaledSize / 2,
        centerY - scaledSize / 2,
        scaledSize,
        scaledSize
      );
    }
  }

  // Restore context
  ctx.restore();
}

function startAnimation() {
  if (animationId) return;

  function animate() {
    animationTime += 16;
    updateRipples(); // Update ripple data
    drawTilingAnimation(); // Tiles now react to ripples
    animationId = requestAnimationFrame(animate);
  }

  animationId = requestAnimationFrame(animate);
  addRippleListeners(); // Add interactive listeners
}

function stopAnimation() {
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
}

// Camera system
let camera = {
  x: 0,
  y: 0,
  zoom: 1,
  minZoom: 0.3, // Will be calculated dynamically
  maxZoom: 3,
  targetX: 0,
  targetY: 0,
  smoothing: 0.1,
};
let needsInitialCentering = false;

// Auto-center camera when canvas is larger than game
function centerCameraIfNeeded() {
  if (!gameState) return;

  const mapPixelWidth = gameState.width * 35 * camera.zoom;
  const mapPixelHeight = gameState.height * 35 * camera.zoom;

  // If canvas is wider than map, center horizontally
  if (canvas.width > mapPixelWidth) {
    camera.x = -(canvas.width - mapPixelWidth) / 2;
    camera.targetX = camera.x;
  }

  // If canvas is taller than map, center vertically
  if (canvas.height > mapPixelHeight) {
    camera.y = -(canvas.height - mapPixelHeight) / 2;
    camera.targetY = camera.y;
  }
}

// Initialize camera position for new games
function initializeCamera() {
  if (!gameState) return;

  // Set initial zoom based on device type
  if (isMobile) {
    camera.zoom = 1.2;
  } else {
    camera.zoom = calculateMinZoom();
  }

  // Flag that we need to center on capital when it arrives
  needsInitialCentering = true;
}

// Calculate dynamic minimum zoom to fit entire map
function calculateMinZoom() {
  if (!gameState) return 0.5;

  const mapPixelWidth = gameState.width * 35;
  const mapPixelHeight = gameState.height * 35;
  const minZoomX = canvas.width / mapPixelWidth;
  const minZoomY = canvas.height / mapPixelHeight;

  // Use the smaller ratio and allow zooming out further to see space around board
  return Math.min(minZoomX, minZoomY) * 0.7; // Allow 30% more zoom out
}

// Special tile defense display tracking
const specialTileDefenseDisplay = new Map(); // tileIndex -> { startTime: timestamp, defense: number }

// Player attack/defense display tracking
const playerAttackDisplay = new Map(); // tileIndex -> { startTime: timestamp, value: number, type: 'attack'|'defense' }

// Render animated number display (reusable for both special tiles and player attacks)
function renderAnimatedNumber(
  ctx,
  x,
  y,
  tileSize,
  camera,
  display,
  isPlayerAttack = false
) {
  const elapsed = Date.now() - display.startTime;
  const duration = 1500;

  if (elapsed < duration) {
    const progress = elapsed / duration;
    const yOffset = -20 * progress * camera.zoom;
    const scale = 1 + 0.5 * (1 - progress);
    const opacity = 1 - progress;

    let color, text;
    if (isPlayerAttack) {
      if (display.type === "attack") {
        color = "0, 255, 0"; // Green for attack
        text = `+${display.value}`;
      } else {
        color = "255, 0, 0"; // Red for defense loss
        text = `-${display.value}`;
      }
    } else {
      // Original special tile logic
      color = display.defense < 10 ? "255, 0, 0" : "0, 0, 0";
      text = display.defense.toString();
    }

    ctx.save();
    ctx.translate(x + tileSize / 2, y + tileSize / 2 + yOffset);
    ctx.scale(scale, scale);
    ctx.fillStyle = `rgba(${color}, ${opacity})`;
    ctx.font = `bold ${Math.max(
      10,
      12 * camera.zoom
    )}px 'Courier New', monospace`;
    ctx.textAlign = "center";
    ctx.fillText(text, 0, 3 * camera.zoom);
    ctx.restore();
    return true;
  }
  return false;
}

// Track which towers have already been processed for discovery
const processedTowers = new Set();

function drawCrownIcon(ctx, x, y, size, color = "#FFD700") {
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  const crownHeight = size * 0.6;
  const crownWidth = size * 0.8;

  ctx.fillStyle = color;
  ctx.strokeStyle = color === "#FFFFFF" ? "#CCCCCC" : "#B8860B";
  ctx.lineWidth = 1;

  // Crown base
  ctx.fillRect(
    centerX - crownWidth / 2,
    centerY + crownHeight / 4,
    crownWidth,
    crownHeight / 4
  );

  // Crown points
  ctx.beginPath();
  ctx.moveTo(centerX - crownWidth / 2, centerY + crownHeight / 4);
  ctx.lineTo(centerX - crownWidth / 4, centerY - crownHeight / 4);
  ctx.lineTo(centerX, centerY);
  ctx.lineTo(centerX + crownWidth / 4, centerY - crownHeight / 4);
  ctx.lineTo(centerX + crownWidth / 2, centerY + crownHeight / 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawTowerIcon(ctx, x, y, size, color = "#4169E1") {
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  const towerWidth = size * 0.4;
  const towerHeight = size * 0.7;

  ctx.fillStyle = color;
  ctx.strokeStyle = color === "#FFFFFF" ? "#CCCCCC" : "#2F4F4F";
  ctx.lineWidth = 1;

  // Tower body
  ctx.fillRect(
    centerX - towerWidth / 2,
    centerY - towerHeight / 2,
    towerWidth,
    towerHeight
  );
  ctx.strokeRect(
    centerX - towerWidth / 2,
    centerY - towerHeight / 2,
    towerWidth,
    towerHeight
  );

  // Tower top
  const topWidth = towerWidth * 1.2;
  ctx.fillRect(
    centerX - topWidth / 2,
    centerY - towerHeight / 2,
    topWidth,
    towerHeight / 4
  );
  ctx.strokeRect(
    centerX - topWidth / 2,
    centerY - towerHeight / 2,
    topWidth,
    towerHeight / 4
  );
}

function drawCityIcon(ctx, x, y, size, color = "#FF6347") {
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  const buildingWidth = size * 0.2;
  const buildingHeight = size * 0.6;

  ctx.fillStyle = color;
  ctx.strokeStyle = color === "#FFFFFF" ? "#CCCCCC" : "#A0522D";
  ctx.lineWidth = 1;

  // Three buildings
  for (let i = 0; i < 3; i++) {
    const offsetX = (i - 1) * buildingWidth * 0.8;
    const height = buildingHeight * (0.7 + i * 0.15);
    ctx.fillRect(
      centerX + offsetX - buildingWidth / 2,
      centerY + buildingHeight / 2 - height,
      buildingWidth,
      height
    );
    ctx.strokeRect(
      centerX + offsetX - buildingWidth / 2,
      centerY + buildingHeight / 2 - height,
      buildingWidth,
      height
    );
  }
}

function drawStrongholdPart(ctx, x, y, size, partIndex, color = "#8B4513") {
  // Draw 1/4 of a fortress across 4 tiles
  // partIndex: 0=top-left, 1=top-right, 2=bottom-left, 3=bottom-right
  ctx.fillStyle = color;
  ctx.strokeStyle = "#654321";
  ctx.lineWidth = 2;

  const wallThickness = size * 0.15;
  
  switch (partIndex) {
    case 0: // Top-left: left wall + top wall
      ctx.fillRect(x, y, wallThickness, size);
      ctx.fillRect(x, y, size, wallThickness);
      ctx.strokeRect(x, y, wallThickness, size);
      ctx.strokeRect(x, y, size, wallThickness);
      break;
    case 1: // Top-right: top wall + right wall
      ctx.fillRect(x, y, size, wallThickness);
      ctx.fillRect(x + size - wallThickness, y, wallThickness, size);
      ctx.strokeRect(x, y, size, wallThickness);
      ctx.strokeRect(x + size - wallThickness, y, wallThickness, size);
      break;
    case 2: // Bottom-left: left wall + bottom wall
      ctx.fillRect(x, y, wallThickness, size);
      ctx.fillRect(x, y + size - wallThickness, size, wallThickness);
      ctx.strokeRect(x, y, wallThickness, size);
      ctx.strokeRect(x, y + size - wallThickness, size, wallThickness);
      break;
    case 3: // Bottom-right: right wall + bottom wall
      ctx.fillRect(x + size - wallThickness, y, wallThickness, size);
      ctx.fillRect(x, y + size - wallThickness, size, wallThickness);
      ctx.strokeRect(x + size - wallThickness, y, wallThickness, size);
      ctx.strokeRect(x, y + size - wallThickness, size, wallThickness);
      break;
  }
}

// Helper function to convert hex color to RGB
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null;
}

// Calculate luminance to determine if color is light or dark
function getLuminance(r, g, b) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

// Get contrasting color (black or white) for given RGB
function getContrastColor(r, g, b) {
  const luminance = getLuminance(r, g, b);
  // Use threshold of 0.3 for good contrast across game colors
  // Colors with luminance > 0.3 should use black text
  return luminance > 0.3 ? "#000000" : "#FFFFFF";
}

// Darken a hex color by a percentage
function darkenColor(hex, percent = 20) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;

  const factor = (100 - percent) / 100;
  const r = Math.round(rgb.r * factor);
  const g = Math.round(rgb.g * factor);
  const b = Math.round(rgb.b * factor);

  return `#${r.toString(16).padStart(2, "0")}${g
    .toString(16)
    .padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

// Lighten a hex color by a percentage
function lightenColor(hex, percent = 20) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;

  const factor = percent / 100;
  const r = Math.round(rgb.r + (255 - rgb.r) * factor);
  const g = Math.round(rgb.g + (255 - rgb.g) * factor);
  const b = Math.round(rgb.b + (255 - rgb.b) * factor);

  return `#${r.toString(16).padStart(2, "0")}${g
    .toString(16)
    .padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
let hasPanned = false; // Track if we actually moved during drag
let panAnimationFrame = null;

let gameState = null;
let selectedTile = null;
let playerIndex = -1;
let gameStarted = false;
let gameEnded = false;
let players = [];
let visibleTiles = new Set();
let playerCapitals = new Map(); // Track each player's starting position
let lastUsername = ""; // Remember last used username
let currentUserId = ""; // Track current user ID
let isHost = false;
let isPreviewMode = false;
let hostSocketId = null;
let isEliminated = false;
let playerSocketMap = new Map(); // playerIndex -> socketId

// Intent-based movement system
let activeIntent = null; // { fromTile, targetTile, path, currentStep }

// Get room ID from URL
const roomId = window.location.pathname.split("/").pop();
document.getElementById("roomId").textContent = roomId;

// Discovered tiles that remain visible permanently
let discoveredTiles = new Set();

// Discovered enemy capitals that remain permanently visible
let discoveredEnemyCapitals = new Set();

// Clear discovered state
function clearState() {
  discoveredTiles.clear();
  discoveredEnemyCapitals.clear();
  processedTowers.clear();
}

// Auto-rejoin if we were previously in this game (disabled - no persistence)
function attemptAutoRejoin() {
  // No auto-rejoin - users must manually rejoin after refresh
}

const emptyColor = "#f0f0f0";
const mountainColor = "#333";
const fogColor = "#888";

// Mobile tab system
function checkIsMobile() {
  const width = window.innerWidth;
  const isMobileUA =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
  const isMobileWidth = width <= 768;
  return isMobileWidth || isMobileUA;
}

const isMobile = checkIsMobile();
let currentMobileTab = "game";

// Connect as viewer initially, then try auto-rejoin
const viewerId = "viewer_" + Date.now();
socket.emit("set_username", viewerId, "Viewer");
socket.emit("join_private", roomId, viewerId);

// No persistence - users must manually rejoin after refresh
setTimeout(attemptAutoRejoin, 100); // Small delay to ensure connection

// Initialize accordion and mobile/desktop controls
initAccordion();

// Initialize players list state (hide when empty)
updatePlayersList();

function toggleAccordion(header) {
  const content = header.nextElementSibling;
  const arrow = header.querySelector(".accordion-arrow");

  header.classList.toggle("active");
  content.classList.toggle("active");
}

// Make function globally accessible
window.toggleAccordion = toggleAccordion;

function initAccordion() {
  // Show appropriate controls based on device type
  const desktopControls = document.getElementById("desktopControls");
  const mobileControls = document.getElementById("mobileControls");

  if (isMobile) {
    desktopControls.style.display = "none";
    mobileControls.style.display = "block";
  } else {
    desktopControls.style.display = "block";
    mobileControls.style.display = "none";
  }
}

// Initialize accordion and mobile/desktop controls
initAccordion();

function initAccordion() {
  // Show appropriate controls based on device type
  const desktopControls = document.getElementById("desktopControls");
  const mobileControls = document.getElementById("mobileControls");

  if (isMobile) {
    desktopControls.style.display = "none";
    mobileControls.style.display = "block";
  } else {
    desktopControls.style.display = "block";
    mobileControls.style.display = "none";
  }
}

socket.on("game_start", (data) => {
  if (window.FogAnalytics) FogAnalytics.track("match_start", { mode: data.gameMode || undefined });
  console.log(
    `[PLAYER_STATE] ${JSON.stringify({
      timestamp: new Date().toISOString(),
      event: "GAME_START_RECEIVED",
      gameId: roomId,
      dataPlayerIndex: data.playerIndex,
      currentPlayerIndex: playerIndex,
      isEliminated,
      gameStartedBefore: gameStarted,
    })}`
  );

  // Play game start sound
  soundManager.play("gameStart");
  closeMobileControls();

  // Clear discovered state for new game
  clearState();

  // Reset elimination state for new game
  isEliminated = false;

  // Reset game ended flag for new game
  gameEnded = false;

  // Disable game mode select when game starts
  const gameModeSelect = document.getElementById("gameModeSelect");
  if (gameModeSelect) {
    gameModeSelect.disabled = true;
  }
  const boardSizeSelect = document.getElementById("boardSizeSelect");
  if (boardSizeSelect) boardSizeSelect.disabled = true;
  const cityDensitySelect = document.getElementById("cityDensitySelect");
  if (cityDensitySelect) cityDensitySelect.disabled = true;
  const mountainDensitySelect = document.getElementById(
    "mountainDensitySelect"
  );
  if (mountainDensitySelect) mountainDensitySelect.disabled = true;
  const towerDensitySelect = document.getElementById("towerDensitySelect");
  if (towerDensitySelect) towerDensitySelect.disabled = true;
  const swampDensitySelect = document.getElementById("swampDensitySelect");
  if (swampDensitySelect) swampDensitySelect.disabled = true;

  if (data.mapData) {
    gameState = parseMapData(data.mapData);

    // Strongholds are always visible - add to discovered tiles immediately
    if (gameState.strongholds) {
      gameState.strongholds.forEach((stronghold) => {
        stronghold.tiles.forEach((tile) => {
          discoveredTiles.add(tile);
        });
      });
    }

    // Log all player positions
    gameState.terrain.forEach((terrain, index) => {
      if (terrain >= 0) {
      }
    });
  }

  document.getElementById("gameStarted").textContent = gameStarted
    ? "Playing"
    : "Started";
  document.getElementById("gameEndNotification").style.display = "none"; // Hide notification
  document.getElementById("gameBoard").style.display = "block"; // Show canvas
  playerIndex = data.playerIndex !== undefined ? data.playerIndex : -1;
  console.log(`🎮 CLIENT game_start set playerIndex to:`, playerIndex);
  gameStarted = true;
  console.log(`🎮 CLIENT game_start set gameStarted to: true`);

  // Hide PWA install button when game starts
  document.getElementById("installBtn").style.display = "none";

  // Initialize camera for new game (zoom only, centering happens after capitals arrive)
  initializeCamera();

  // Stop animation when game starts
  stopAnimation();

  updateButtonVisibility(); // Update button visibility

  resizeCanvas();
  selectCapital();
  drawGame();

  // Focus canvas for keyboard controls
  canvas.focus();
});

socket.on("game_info", (data) => {
  document.getElementById("spectatorCount").textContent = data.spectatorCount;
  document.getElementById("hostName").textContent = data.hostName || "-";
  hostSocketId = data.hostSocketId;

  // Update host status based on server data
  isHost = data.hostSocketId === socket.id;

  // Show/hide game options based on host status
  const gameOptionsSection = document.querySelector(".game-options-section");
  if (gameOptionsSection && isHost) {
    gameOptionsSection.classList.remove("hidden");
  } else if (gameOptionsSection) {
    gameOptionsSection.classList.add("hidden");
  }

  let foundFirst = false;
  const optionSections = document.querySelectorAll(".options-section");
  for (const element of optionSections) {
    if (!element.classList.contains("hidden") && !foundFirst) {
      element.classList.add("first-non-hidden");
      foundFirst = true;
    } else {
      element.classList.remove("first-non-hidden");
    }
  }

  // Show/hide host indicator
  const hostIndicator = document.getElementById("hostIndicator");
  if (hostIndicator) {
    if (isHost) {
      hostIndicator.innerText =
        "You are the host - you can start the game and manage players";
      hostIndicator.style.display = "block";
      hostIndicator.classList.add("you-are-host");
      hostIndicator.classList.remove("other-is-host");
    } else if (data.hostName) {
      hostIndicator.innerText = `${data.hostName} is the host`;
      hostIndicator.classList.remove("you-are-host");
      hostIndicator.classList.add("other-is-host");
      hostIndicator.style.display = "block";
    } else {
      hostIndicator.style.display = "none";
    }
  }

  // Update player socket mapping
  if (data.playerSocketMap) {
    playerSocketMap = new Map(Object.entries(data.playerSocketMap));
  }

  // Show/hide buttons based on status
  updateButtonVisibility();

  // Update player list to show/hide "Make Host" buttons
  updatePlayersList();
});

function updateButtonVisibility() {
  const joinControls = document.getElementById("joinControls");
  const gameOverlay = document.getElementById("gameOverlay");
  const overlayStartBtn = document.getElementById("overlayStartBtn");
  const inlineStartBtn = document.getElementById("startBtn");
  const joinBtn = document.getElementById("joinBtn");
  const leaveBtn = document.getElementById("leaveBtn");
  const abandonBtn = document.getElementById("abandonBtn");
  const endBotGameBtn = document.getElementById("endBotGameBtn");

  if (gameStarted) {
    // Game is active - hide join/leave controls and overlay, show abandon for players
    isPreviewMode = false;
    joinControls.style.display = "none";
    if (gameOverlay) gameOverlay.style.display = "none";

    // Show abandon button only for active players (not viewers or eliminated)
    if (abandonBtn && playerIndex >= 0 && !isEliminated) {
      abandonBtn.style.display = "inline-block";
    } else if (abandonBtn) {
      abandonBtn.style.display = "none";
    }

    // Show end bot game button for viewers when only bots remain
    if (endBotGameBtn && playerIndex < 0 && players) {
      const activePlayers = players.filter((p) => !p.eliminated);
      const humanPlayers = activePlayers.filter((p) => !p.isBot);
      endBotGameBtn.style.display =
        humanPlayers.length === 0 ? "inline-block" : "none";
    } else if (endBotGameBtn) {
      endBotGameBtn.style.display = "none";
    }
  } else if (playerIndex >= 0) {
    // Joined but game not started - show leave button, hide join controls, show overlay
    joinBtn.style.display = "none";
    leaveBtn.style.display = "inline-block";
    if (abandonBtn) abandonBtn.style.display = "none";
    if (endBotGameBtn) endBotGameBtn.style.display = "none";
    document.getElementById("usernameInput").style.display = "none";
    if (gameOverlay) gameOverlay.style.display = "flex";
  } else {
    // Not joined and game not started - show join controls, hide leave button, show overlay
    joinControls.style.display = "flex";
    joinBtn.style.display = "inline-block";
    leaveBtn.style.display = "none";
    if (abandonBtn) abandonBtn.style.display = "none";
    if (endBotGameBtn) endBotGameBtn.style.display = "none";
    document.getElementById("usernameInput").style.display = "block";
    if (gameOverlay) gameOverlay.style.display = "flex";
  }

  // Show start button only when there are 2+ players and user is host
  const playerCount = players ? players.length : 0;
  const canStart = isHost && !gameStarted && playerCount >= 2;

  if (overlayStartBtn) {
    overlayStartBtn.style.opacity = canStart ? 1 : 0;
  }

  // Show "Start New Game" button with same conditions
  const overlayStartBtn2 = document.getElementById("overlayStartBtn2");
  if (overlayStartBtn2) {
    overlayStartBtn2.style.display = canStart ? "block" : "none";
  }

  if (inlineStartBtn && canStart) {
    inlineStartBtn.classList.remove("hidden");
  } else {
    inlineStartBtn.classList.add("hidden");
  }
}

socket.on("joined_as_player", (data) => {
  if (data && data.reconnectToken) localStorage.setItem("fogReconnect:" + roomId, data.reconnectToken);
  playerIndex = data.playerIndex;
  updateButtonVisibility(); // Update button visibility
});

socket.on("player_joined", (data) => {
  console.log(
    `[PLAYER_STATE] ${JSON.stringify({
      timestamp: new Date().toISOString(),
      event: "PLAYER_JOINED_RECEIVED",
      gameId: roomId,
      yourPlayerIndex: data.yourPlayerIndex,
      currentPlayerIndex: playerIndex,
      playersCount: data.players?.length,
      playersList: data.players?.map((p) => ({
        username: p.username,
        index: p.index,
        eliminated: p.eliminated,
      })),
    })}`
  );

  players = data.players;

  // Server tells us our playerIndex when we're rejoined
  if (data.yourPlayerIndex !== undefined) {
    console.log(
      `[PLAYER_STATE] ${JSON.stringify({
        timestamp: new Date().toISOString(),
        event: "PLAYER_INDEX_RESTORED",
        gameId: roomId,
        oldPlayerIndex: playerIndex,
        newPlayerIndex: data.yourPlayerIndex,
      })}`
    );
    playerIndex = data.yourPlayerIndex;
    isEliminated = false;
  }

  // Check if current player is eliminated
  if (playerIndex >= 0 && players[playerIndex]?.eliminated) {
    isEliminated = true;
    playerIndex = -1; // Convert to viewer
    selectedTile = null;
    updateVisibleTiles(); // Update visibility to show full map
    updateButtonVisibility(); // Update button visibility
    drawGame();
  }

  updatePlayersList();
  updateTerritoryProgressBar();
});

socket.on("disconnect", () => {
  // If we were a joined player but game hasn't started, leave the game
  if (playerIndex >= 0 && !gameStarted) {
    leaveGame();
  }

  // Show reconnection message
  const notification = document.getElementById("gameEndNotification");
  const gameEndText = document.getElementById("gameEndText");
  gameEndText.textContent = "Connection lost - attempting to reconnect...";
  gameEndText.style.color = "#ff9800";
  notification.style.display = "block";
});

socket.on("connect", () => {
  // Hide reconnection message
  const notification = document.getElementById("gameEndNotification");
  if (notification.style.display === "block") {
    notification.style.display = "none";
  }

  // Attempt to rejoin only if we were previously in an active game
  if (playerIndex >= 0 && lastUsername && gameStarted) {
    // Reuse the same userId from localStorage so server recognizes us
    let userId = localStorage.getItem("userId");
    if (!userId) {
      userId = "human_" + Date.now();
      localStorage.setItem("userId", userId);
    }
    socket.emit("set_username", userId, lastUsername);
    socket.emit("join_private", roomId, userId, localStorage.getItem("fogReconnect:" + roomId) || undefined);
  }
});

socket.on("username_taken", (data) => {
  alert(
    `Username "${data.username}" is already taken. Please choose a different username.`
  );
  document.getElementById("usernameInput").focus();
});

socket.on("game_already_started", () => {
  alert("Cannot join - game has already started. You can spectate instead.");
  // Switch to viewer mode
  socket.emit("join_as_viewer", { gameId: currentGameId });
});

function handleGameEnd() {
  console.log(
    `[PLAYER_STATE] ${JSON.stringify({
      timestamp: new Date().toISOString(),
      event: "GAME_END_CLIENT",
      gameId: roomId,
      playerIndex,
      wasEliminated: isEliminated,
    })}`
  );

  gameStarted = false;
  gameEnded = true;

  // Re-enable game mode select when game ends
  const gameModeSelect = document.getElementById("gameModeSelect");
  if (gameModeSelect) {
    gameModeSelect.disabled = false;
  }
  const boardSizeSelect = document.getElementById("boardSizeSelect");
  if (boardSizeSelect) boardSizeSelect.disabled = false;
  const cityDensitySelect = document.getElementById("cityDensitySelect");
  if (cityDensitySelect) cityDensitySelect.disabled = false;
  const mountainDensitySelect = document.getElementById(
    "mountainDensitySelect"
  );
  if (mountainDensitySelect) mountainDensitySelect.disabled = false;
  const towerDensitySelect = document.getElementById("towerDensitySelect");
  if (towerDensitySelect) towerDensitySelect.disabled = false;
  const swampDensitySelect = document.getElementById("swampDensitySelect");
  if (swampDensitySelect) swampDensitySelect.disabled = false;

  // Hide game-only UI elements
  const elementsHiddenOutsideGame =
    document.querySelectorAll(".hideOutsideGame");
  for (const element of elementsHiddenOutsideGame) {
    element.classList.add("hidden");
  }

  // Show PWA install button (if not already prompted)
  if (!localStorage.getItem("pwa-install-prompted")) {
    document.getElementById("installBtn").style.display = "inline-block";
  }

  // Clear stale data
  playerCapitals.clear();
  clearState();

  // Don't reset playerIndex - it should remain stable between games
  // playerIndex stays as-is so server can auto-rejoin us
  selectedTile = null;
  document.getElementById("gameStarted").textContent = "Game Ended";

  // Start animation
  startAnimation();

  // Update UI
  updateVisibleTiles();
  updateButtonVisibility();
  drawGame();
}

socket.on("game_won", (data) => {
  if (window.FogAnalytics) FogAnalytics.track("match_finish", { won: data.winner === playerIndex, players: (players || []).length });
  handleGameEnd();
  if (data && data.winner !== undefined && players[data.winner]) {
    const winnerName = players[data.winner].username || "Unknown";
    showGameOverWithStats(winnerName, data);
  }
});

socket.on("attack_result", (data) => {
  if (data.success) {
    setSelectedTile(data.to);
    updateVisibleTiles();
  } else {
    // Keep the original tile selected on failed moves
    // selectedTile remains unchanged
    drawGame();
  }

  // Show attack/defense animations for player vs player attacks only
  if (data.attackInfo) {
    // Play sound based on territory type (regardless of success)
    switch (data.attackInfo.territoryType) {
      case "neutral":
        soundManager.play("captureUnowned");
        break;
      case "owned":
        soundManager.play("moveToOwned");
        break;
      case "city":
      case "tower":
        soundManager.play("attackSpecial"); // Always play attack sound
        if (data.success) {
          soundManager.play("captureSpecial"); // Also play capture sound
        }
        break;
      case "enemy":
        soundManager.play("attackEnemy");
        break;
      case "capital":
        if (data.success) {
          soundManager.play("captureCapital");
        } else {
          soundManager.play("attackCapital");
        }
        break;
    }

    // Show animations only for player vs player attacks
    if (data.attackInfo.isPlayerVsPlayer) {
      // Show attack animation on source tile
      if (data.attackInfo.attackForce) {
        playerAttackDisplay.set(data.from, {
          startTime: Date.now(),
          value: data.attackInfo.attackForce,
          type: "attack",
        });
      }

      // Show defense animation on target tile
      if (data.attackInfo.defenderLoss) {
        playerAttackDisplay.set(data.to, {
          startTime: Date.now(),
          value: data.attackInfo.defenderLoss,
          type: "defense",
        });
      }
    }
  }

  // Force a redraw to show any defense numbers that were set in attemptMove
  drawGame();
});

// Track last turn we played army bonus sound for
let lastArmyBonusTurn = -1;

socket.on("game_update", (data) => {
  // Stop animation when game state is received
  stopAnimation();

  if (data.map_diff && data.map_diff.length > 0) {
    const patchedMap = patch([], data.map_diff);

    gameState = parseMapData(patchedMap);

    // Strongholds are always visible - add to discovered tiles
    if (gameState.strongholds) {
      gameState.strongholds.forEach((stronghold) => {
        stronghold.tiles.forEach((tile) => {
          discoveredTiles.add(tile);
        });
      });
    }

    // Log all player positions
    gameState.terrain.forEach((terrain, index) => {
      if (terrain >= 0) {
      }
    });

    // Update players data if provided
    if (data.players) {
      gameState.players = data.players;
    }

    // Handle swamp drains - show -1 popup
    if (data.swampDrains && data.swampDrains.length > 0) {
      data.swampDrains.forEach((drain) => {
        // Only show for current player's tiles or if viewer
        if (playerIndex < 0 || drain.player === playerIndex) {
          playerAttackDisplay.set(drain.tile, {
            startTime: Date.now(),
            value: 1,
            type: "defense",
          });
        }
      });
    }

    // Update game mode if provided
    if (data.gameMode) {
      gameState.gameMode = data.gameMode;
      const select = document.getElementById("gameModeSelect");
      if (select) {
        select.value = data.gameMode;
      }
      updateGameModeDisplay(data.gameMode);
    }

    // Update turn if provided
    if (data.turn !== undefined) {
      gameState.turn = data.turn;
      updateTurnDisplay();

      // Play army bonus sound on turn 25 and multiples (only once per turn)
      if (
        gameState.turn > 0 &&
        gameState.turn % 25 === 0 &&
        gameState.turn !== lastArmyBonusTurn
      ) {
        soundManager.play("armyBonus");
        lastArmyBonusTurn = gameState.turn;
      }
    }

    // Update cities and lookout towers if provided
    if (data.cities_diff) {
      gameState.cities = patch(gameState.cities || [], data.cities_diff);
    }
    if (data.lookoutTowers_diff) {
      gameState.lookoutTowers = patch(
        gameState.lookoutTowers || [],
        data.lookoutTowers_diff
      );
    }

    // Update capitals if provided (with validation)
    if (data.capitals) {
      // Validate received capital data
      const validatedCapitals = data.capitals.map((pos, index) => {
        if (
          pos >= 0 &&
          pos < gameState.terrain.length &&
          gameState.terrain[pos] !== -2
        ) {
          return pos;
        }
        return -1; // Invalid position
      });
      gameState.capitals = validatedCapitals;

      // Debug log for data integrity issues
      const invalidCount = data.capitals.filter(
        (pos, i) => pos !== validatedCapitals[i]
      ).length;
      if (invalidCount > 0) {
        console.warn(
          `🚨 Data integrity issue: ${invalidCount} invalid capital positions received`
        );
      }

      // Center camera on player's capital at game start
      if (needsInitialCentering && playerIndex >= 0) {
        const capitalPos = validatedCapitals[playerIndex];
        if (capitalPos >= 0) {
          const row = Math.floor(capitalPos / gameState.width);
          const col = capitalPos % gameState.width;
          
          const tileWorldX = (col * 35 + 17.5) * camera.zoom;
          const tileWorldY = (row * 35 + 17.5) * camera.zoom;
          
          camera.x = tileWorldX - canvas.width / 2;
          camera.y = tileWorldY - canvas.height / 2;
          
          camera.targetX = camera.x;
          camera.targetY = camera.y;
          needsInitialCentering = false;
        }
      }
    }

    // Auto-select player's capital on first update if no tile selected
    if (selectedTile === null && playerIndex >= 0 && data.capitals) {
      const capitalPos = data.capitals[playerIndex];
      if (capitalPos !== undefined) {
        setSelectedTile(capitalPos);
      }
    }

    // Check if current player got eliminated this turn
    if (
      playerIndex >= 0 &&
      gameState.players &&
      gameState.players[playerIndex]?.eliminated &&
      !isEliminated
    ) {
      isEliminated = true;
    }

    // Track capitals (starting positions)
    if (gameState && gameStarted) {
      for (let i = 0; i < gameState.terrain.length; i++) {
        const terrain = gameState.terrain[i];
        if (terrain >= 0 && gameState.armies[i] > 0) {
          // Check if this might be a starting position (any army count for capitals)
          if (!playerCapitals.has(terrain)) {
            playerCapitals.set(terrain, i);
          }
        }
      }
    }

    updateVisibleTiles();

    // Execute intent-based movement
    if (activeIntent && activeIntent.currentStep <= activeIntent.path.length) {
      const currentTile =
        activeIntent.currentStep === 0
          ? activeIntent.fromTile
          : activeIntent.path[activeIntent.currentStep - 1];
      const nextTile =
        activeIntent.currentStep < activeIntent.path.length
          ? activeIntent.path[activeIntent.currentStep]
          : activeIntent.targetTile;

      if (
        gameState.armies[currentTile] > 1 &&
        isAdjacent(currentTile, nextTile)
      ) {
        // Capture defense value before attack for special tiles
        if (
          gameState.lookoutTowers?.includes(nextTile) ||
          gameState.cities?.includes(nextTile)
        ) {
          const isTower = gameState.lookoutTowers?.includes(nextTile);
          const preAttackDefense = isTower
            ? gameState.towerDefense?.[nextTile]
            : gameState.armies[nextTile];
          if (preAttackDefense !== undefined) {
            specialTileDefenseDisplay.set(nextTile, {
              startTime: Date.now(),
              defense: Math.max(
                0,
                preAttackDefense - (gameState.armies[currentTile] - 1)
              ),
            });
          }
        }

        socket.emit("attack", currentTile, nextTile);
        activeIntent.currentStep++;

        // Check if we've reached the target
        if (activeIntent.currentStep > activeIntent.path.length) {
          setSelectedTile(activeIntent.targetTile);
          activeIntent = null; // Clear completed intent
        }
      } else {
        activeIntent = null; // Clear invalid intent
      }
    }

    drawGame();
    updatePlayersList(); // Update stats display
    updateTerritoryProgressBar(); // Update header territory bar
  }
});

socket.on("capitalCaptured", () => {
  soundManager.play("capitalLost");
});

socket.on("territoryCaptured", () => {
  soundManager.play("territoryLost");
});

socket.on("game_end", (data) => {
  handleGameEnd();

  // Show notification with winner info
  const notification = document.getElementById("gameEndNotification");
  const gameEndText = document.getElementById("gameEndText");

  if (data?.winner) {
    gameEndText.textContent = `🏆 ${data.winner.username} wins!`;
    gameEndText.style.color = "#4CAF50";
  } else {
    gameEndText.textContent = "Game ended";
    gameEndText.style.color = "#666";
  }

  notification.style.display = "block";
});

function updateTurnDisplay() {
  const turnElement = document.getElementById("turnNumber");
  const countdownElement = document.getElementById("armyCountdown");

  if (turnElement && gameState && gameState.turn !== undefined) {
    turnElement.textContent = gameState.turn;

    // Flash on turn 25 and multiples of 25 (army bonus turns)
    if (gameState.turn > 0 && gameState.turn % 25 === 0) {
      turnElement.classList.add("flash-bonus");
      setTimeout(() => {
        turnElement.classList.remove("flash-bonus");
      }, 2000); // Flash for 2 seconds
    }

    // Calculate countdown to next army bonus turn
    if (countdownElement) {
      const nextBonusTurn = Math.ceil((gameState.turn + 1) / 25) * 25;
      const turnsUntilBonus = nextBonusTurn - gameState.turn;
      countdownElement.textContent = turnsUntilBonus;
    }
  }
}

function updateTerritoryProgressBar() {
  const progressBar = document.getElementById("territoryProgressBar");
  if (!progressBar) {
    return;
  }

  if (!players || players.length === 0 || !gameState) {
    progressBar.innerHTML = "";
    return;
  }

  const stats = calculatePlayerStats();
  const totalTerritories = Object.values(stats).reduce(
    (sum, stat) => sum + stat.tiles,
    0
  );

  if (totalTerritories === 0) {
    progressBar.innerHTML = "";
    return;
  }

  // Create segments for players with territories
  const segments = players
    .map((player, index) => ({
      ...player,
      index,
      territories: stats[index]?.tiles || 0,
      percentage: ((stats[index]?.tiles || 0) / totalTerritories) * 100,
    }))
    .filter((player) => player.territories > 0)
    .sort((a, b) => b.territories - a.territories);

  progressBar.innerHTML = "";

  segments.forEach((player) => {
    const segment = document.createElement("div");
    segment.className = "territory-segment";
    segment.style.backgroundColor = playerColors[player.index];
    segment.style.width = `${player.percentage}%`;

    // Truncate username based on segment width
    let displayName = player.username;
    if (player.percentage < 15) {
      displayName = player.username.substring(0, 3);
    } else if (player.percentage < 25) {
      displayName = player.username.substring(0, 6);
    }

    segment.textContent = displayName;
    segment.title = `${player.username}: ${
      player.territories
    } territories (${player.percentage.toFixed(1)}%)`;

    progressBar.appendChild(segment);
  });
}

function updateVisibleTiles() {
  if (!gameState) return;

  visibleTiles.clear();

  // Viewers, eliminated players, AND players between games see everything
  if (playerIndex < 0 || isEliminated || !gameStarted) {
    console.log(`🌫️ CLIENT No fog: showing all tiles`);
    for (let i = 0; i < gameState.terrain.length; i++) {
      visibleTiles.add(i);
    }
    return;
  }

  // Add discovered tiles (permanently visible)
  discoveredTiles.forEach((tile) => visibleTiles.add(tile));

  // Strongholds are always visible to all players (no fog)
  if (gameState.strongholds) {
    gameState.strongholds.forEach((stronghold) => {
      stronghold.tiles.forEach((tile) => {
        visibleTiles.add(tile);
        discoveredTiles.add(tile); // Permanently discovered
      });
    });
  }

  // Active players see fog of war
  for (let i = 0; i < gameState.terrain.length; i++) {
    if (gameState.terrain[i] === playerIndex) {
      visibleTiles.add(i);

      // Check if this is a captured lookout tower for extended vision
      if (
        gameState.lookoutTowers &&
        gameState.lookoutTowers.includes(i) &&
        gameState.terrain[i] === playerIndex
      ) {
        // Only captured lookout towers provide 5-tile radius vision
        const towerVision = getTilesInRadius(i, 5);
        towerVision.forEach((tile) => {
          visibleTiles.add(tile);
        });

        // Only add to discovered tiles if this tower hasn't been processed before
        if (!processedTowers.has(i)) {
          towerVision.forEach((tile) => {
            discoveredTiles.add(tile); // Permanently discover these tiles

            // Check if this discovered tile contains an enemy capital
            if (gameState.capitals && gameState.capitals.includes(tile)) {
              const capitalOwner = gameState.capitals.indexOf(tile);
              if (capitalOwner !== playerIndex && capitalOwner >= 0) {
                discoveredEnemyCapitals.add(tile);
              }
            }
          });
          processedTowers.add(i);
        }
      } else {
        // Check if this is part of an owned stronghold for extended vision
        if (gameState.strongholds) {
          const ownedStronghold = gameState.strongholds.find(
            (s) => s.owner === playerIndex && s.tiles.includes(i)
          );
          if (ownedStronghold) {
            // Owned stronghold provides 3-tile radius vision from center
            const centerTile = ownedStronghold.tiles[0]; // Use top-left as reference
            const strongholdVision = getTilesInRadius(centerTile, 3);
            strongholdVision.forEach((tile) => visibleTiles.add(tile));
          } else {
            // Regular tiles provide adjacent vision
            const adjacent = getAdjacentTiles(i);
            adjacent.forEach((adj) => visibleTiles.add(adj));
          }
        } else {
          // Regular tiles provide adjacent vision
          const adjacent = getAdjacentTiles(i);
          adjacent.forEach((adj) => visibleTiles.add(adj));
        }
      }
    }
  }
}

function getAdjacentTiles(tileIndex) {
  const adjacent = [];
  const row = Math.floor(tileIndex / gameState.width);
  const col = tileIndex % gameState.width;

  // 8-directional (including diagonals)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue; // Skip the tile itself

      const newRow = row + dr;
      const newCol = col + dc;

      if (
        newRow >= 0 &&
        newRow < gameState.height &&
        newCol >= 0 &&
        newCol < gameState.width
      ) {
        adjacent.push(newRow * gameState.width + newCol);
      }
    }
  }

  return adjacent;
}

function getTilesInRadius(tileIndex, radius) {
  const tiles = [];
  const row = Math.floor(tileIndex / gameState.width);
  const col = tileIndex % gameState.width;

  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      // Use circular distance instead of square
      const distance = Math.sqrt(dr * dr + dc * dc);
      if (distance > radius) continue;

      const newRow = row + dr;
      const newCol = col + dc;

      if (
        newRow >= 0 &&
        newRow < gameState.height &&
        newCol >= 0 &&
        newCol < gameState.width
      ) {
        tiles.push(newRow * gameState.width + newCol);
      }
    }
  }

  return tiles;
}

function patch(old, diff) {
  const out = [];
  let i = 0;
  while (i < diff.length) {
    if (diff[i]) {
      out.push(...old.slice(out.length, out.length + diff[i]));
    }
    i++;
    if (i < diff.length && diff[i]) {
      out.push(...diff.slice(i + 1, i + 1 + diff[i]));
      i += diff[i];
    }
    i++;
  }
  return out;
}

function parseMapData(mapData) {
  const width = mapData[0];
  const height = mapData[1];
  const citiesCount = mapData[2];
  let offset = 3;
  const cities = mapData.slice(offset, offset + citiesCount);
  offset += citiesCount;
  const towersCount = mapData[offset];
  offset++;
  const lookoutTowers = mapData.slice(offset, offset + towersCount);
  offset += towersCount;
  
  // Parse strongholds: [count, tile1, tile2, tile3, tile4, owner, defense, ...]
  const strongholdsCount = mapData[offset];
  offset++;
  const strongholds = [];
  for (let i = 0; i < strongholdsCount; i++) {
    const tiles = [
      mapData[offset],
      mapData[offset + 1],
      mapData[offset + 2],
      mapData[offset + 3]
    ];
    const owner = mapData[offset + 4];
    const defense = mapData[offset + 5];
    strongholds.push({ tiles, owner, defense });
    offset += 6;
  }
  
  // Parse swamps: [regionCount, region1Length, ...region1Tiles, region2Length, ...region2Tiles, ...]
  const swampsCount = mapData[offset];
  offset++;
  const swamps = [];
  for (let i = 0; i < swampsCount; i++) {
    const regionLength = mapData[offset];
    offset++;
    const region = mapData.slice(offset, offset + regionLength);
    swamps.push(region);
    offset += regionLength;
  }
  
  const size = width * height;
  const armies = mapData.slice(offset, offset + size);
  offset += size;
  const terrain = mapData.slice(offset, offset + size);
  offset += size;
  const towerDefense = mapData.slice(offset, offset + size);
  offset += size;
  const ghostTerrain = mapData.slice(offset, offset + size);

  return {
    width,
    height,
    armies,
    terrain,
    towerDefense,
    ghostTerrain,
    capitals: [],
    cities,
    lookoutTowers,
    strongholds,
    swamps,
  };
}

function setSelectedTile(tileIndex) {
  selectedTile = tileIndex;
  // Camera follow disabled - manual panning only
  // if (tileIndex !== null) {
  //   updateCamera();
  // }
  drawGame();
}

// Check if a tile is adjacent to a mountain
function isAdjacentToMountain(tileIndex) {
  if (!gameState) return false;

  const width = gameState.width;
  const row = Math.floor(tileIndex / width);
  const col = tileIndex % width;

  // Check all 4 adjacent tiles
  const adjacentTiles = [
    (row - 1) * width + col, // up
    (row + 1) * width + col, // down
    row * width + (col - 1), // left
    row * width + (col + 1), // right
  ];

  return adjacentTiles.some((adjTile) => {
    if (adjTile >= 0 && adjTile < gameState.terrain.length) {
      return gameState.terrain[adjTile] === -2; // TILE_MOUNTAIN
    }
    return false;
  });
}

function attemptMove(fromTile, toTile) {
  if (!gameState || !visibleTiles.has(toTile)) return false;

  // Check if trying to attack a mountain
  if (gameState.terrain[toTile] === -2) {
    // TILE_MOUNTAIN
    soundManager.play("mountainAdjacent");
    return false;
  }

  if (gameState.armies[fromTile] > 1) {
    // Capture defense value before attack for special tiles
    if (
      gameState.lookoutTowers?.includes(toTile) ||
      gameState.cities?.includes(toTile)
    ) {
      const isTower = gameState.lookoutTowers?.includes(toTile);
      const preAttackDefense = isTower
        ? gameState.towerDefense?.[toTile]
        : gameState.armies[toTile];
      if (preAttackDefense !== undefined) {
        specialTileDefenseDisplay.set(toTile, {
          startTime: Date.now(),
          defense: Math.max(
            0,
            preAttackDefense - (gameState.armies[fromTile] - 1)
          ),
        });
      }
    }

    // Have armies to move - attempt attack/move
    socket.emit("attack", fromTile, toTile);
    return true;
  } else if (gameState.terrain[toTile] === playerIndex) {
    // Can't move but target is owned - change selection
    setSelectedTile(toTile);
    return true;
  } else {
    // Insufficient armies to attack - play error sound
    soundManager.play("insufficientArmies");
    return false;
  }
  return false;
}

function updateCamera() {
  if (!gameState || selectedTile === null) return;

  const tileSize = 35 * camera.zoom;
  const row = Math.floor(selectedTile / gameState.width);
  const col = selectedTile % gameState.width;

  // World position of selected tile center
  const tileWorldX = (col * 35 + 17.5) * camera.zoom;
  const tileWorldY = (row * 35 + 17.5) * camera.zoom;

  const mapWidth = gameState.width * 35 * camera.zoom;
  const mapHeight = gameState.height * 35 * camera.zoom;

  // Calculate the effective viewport (the area where the game is actually displayed)
  let effectiveViewportX,
    effectiveViewportY,
    effectiveViewportWidth,
    effectiveViewportHeight;

  if (canvas.width > mapWidth) {
    // Canvas is wider than map - game is centered horizontally
    effectiveViewportX = (canvas.width - mapWidth) / 2;
    effectiveViewportWidth = mapWidth;
  } else {
    // Map is wider than canvas - use full canvas width
    effectiveViewportX = 0;
    effectiveViewportWidth = canvas.width;
  }

  if (canvas.height > mapHeight) {
    // Canvas is taller than map - game is centered vertically
    effectiveViewportY = (canvas.height - mapHeight) / 2;
    effectiveViewportHeight = mapHeight;
  } else {
    // Map is taller than canvas - use full canvas height
    effectiveViewportY = 0;
    effectiveViewportHeight = canvas.height;
  }

  // Screen position of tile relative to the effective viewport
  const tileScreenX = tileWorldX - camera.x - effectiveViewportX;
  const tileScreenY = tileWorldY - camera.y - effectiveViewportY;

  // Define edge margins relative to effective viewport
  const marginX = effectiveViewportWidth * 0.25;
  const marginY = effectiveViewportHeight * 0.25;

  // Calculate target camera position to center tile in viewport
  const targetCameraX = tileWorldX - canvas.width / 2;
  const targetCameraY = tileWorldY - canvas.height / 2;

  // Only update camera if tile is near the edge (follow behavior, not always center)
  if (tileScreenX < marginX) {
    // Tile is too close to left edge
    camera.targetX = targetCameraX;
  } else if (tileScreenX > effectiveViewportWidth - marginX) {
    // Tile is too close to right edge
    camera.targetX = targetCameraX;
  }

  if (tileScreenY < marginY) {
    // Tile is too close to top edge
    camera.targetY = targetCameraY;
  } else if (tileScreenY > effectiveViewportHeight - marginY) {
    // Tile is too close to bottom edge
    camera.targetY = targetCameraY;
  }

  // Apply bounds checking - but allow camera movement when canvas is larger than map
  if (canvas.width <= mapWidth) {
    camera.targetX = Math.max(
      0,
      Math.min(camera.targetX, mapWidth - canvas.width)
    );
  }

  if (canvas.height <= mapHeight) {
    camera.targetY = Math.max(
      0,
      Math.min(camera.targetY, mapHeight - canvas.height)
    );
  }

  // Smooth interpolation toward target
  const deltaX = camera.targetX - camera.x;
  const deltaY = camera.targetY - camera.y;

  if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) {
    camera.x += deltaX * camera.smoothing;
    camera.y += deltaY * camera.smoothing;

    // Redraw if camera moved significantly
    drawGame();
    requestAnimationFrame(updateCamera);
  }
}

function drawGame() {
  if (!gameState) return;

  const tileSize = 35 * camera.zoom;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Save context for camera transform
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  for (let i = 0; i < gameState.terrain.length; i++) {
    const row = Math.floor(i / gameState.width);
    const col = i % gameState.width;
    const x = col * tileSize;
    const y = row * tileSize;

    // Skip tiles outside viewport
    if (
      x + tileSize < camera.x ||
      x > camera.x + canvas.width ||
      y + tileSize < camera.y ||
      y > camera.y + canvas.height
    ) {
      continue;
    }

    // Check if tile is visible to current player (or show all if game ended)
    const isVisible =
      isPreviewMode || playerIndex < 0 || visibleTiles.has(i) || gameEnded;

    if (!isVisible) {
      // Draw fog of war with multidimensional shimmer wave
      const time = Date.now() * 0.001;

      // Make fog adjustments here:
      // - WAVE_SPEED: Controls how fast the waves move (default: 2)
      // - INTENSITY: Controls shimmer strength (default: 0.15, range: 0.05-0.3)
      // - DOT_MULTIPLIER: Controls dot shimmer (default: 0.6, range: 0.3-1.2)
      // Higher values = more dramatic effect, lower = more subtle
      const WAVE_SPEED = 2;
      const INTENSITY = 0.2;
      const DOT_MULTIPLIER = 0.7;

      // Multidimensional wave - like ripples in water from multiple sources
      // Each wave has different direction and frequency for natural interaction
      const wave1 = Math.sin(time * WAVE_SPEED + (row + col) * 0.5) * 0.5 + 0.5;
      const wave2 =
        Math.sin(time * WAVE_SPEED * 0.7 + (row - col) * 0.4) * 0.5 + 0.5;
      const wave3 =
        Math.sin(time * WAVE_SPEED * 1.3 + row * 0.3 + col * 0.2) * 0.5 + 0.5;

      // Combine waves for interference pattern (like water ripples)
      const combinedWave = (wave1 + wave2 + wave3) / 3;
      const shimmerIntensity = combinedWave * INTENSITY;

      const fogGradient = ctx.createLinearGradient(x, y, x, y + tileSize);
      const baseOpacity1 = 0.57 + shimmerIntensity;
      const baseOpacity2 = 0.72 + shimmerIntensity;
      fogGradient.addColorStop(0, `rgba(205, 212, 233, ${baseOpacity1})`);
      fogGradient.addColorStop(1, `rgba(232, 234, 244, ${baseOpacity2})`);
      ctx.fillStyle = fogGradient;
      ctx.fillRect(x, y, tileSize, tileSize);

      // Add animated fog pattern with shimmer
      ctx.fillStyle = `rgba(255,255,255,${
        0.13 + shimmerIntensity * DOT_MULTIPLIER
      })`;
      for (let fx = 0; fx < tileSize; fx += 6) {
        for (let fy = 0; fy < tileSize; fy += 6) {
          if ((fx + fy) % 12 === 0) {
            ctx.fillRect(x + fx, y + fy, 2, 2);
          }
        }
      }
    } else {
      // Draw visible tile
      const terrain = gameState.terrain[i];
      const ghostTerrain = gameState.ghostTerrain
        ? gameState.ghostTerrain[i]
        : -1;
      const isCity = gameState.cities && gameState.cities.includes(i);
      const isTower =
        gameState.lookoutTowers && gameState.lookoutTowers.includes(i);
      
      // Check if this tile is part of a stronghold
      let strongholdInfo = null;
      if (gameState.strongholds) {
        for (let s = 0; s < gameState.strongholds.length; s++) {
          const stronghold = gameState.strongholds[s];
          const tileIndex = stronghold.tiles.indexOf(i);
          if (tileIndex !== -1) {
            strongholdInfo = { stronghold, partIndex: tileIndex };
            break;
          }
        }
      }

      let tileBaseColor = emptyColor; // Track the base color for contrast calculation

      if (terrain === -2) {
        // Mountain
        ctx.fillStyle = mountainColor;
        tileBaseColor = mountainColor;
      } else if (terrain === -8) {
        // Swamp - medium green with texture similar to fog
        const time = Date.now() * 0.0005;
        const wave1 = Math.sin(time + (row + col) * 0.3) * 0.5 + 0.5;
        const wave2 = Math.sin(time * 0.8 + (row - col) * 0.25) * 0.5 + 0.5;
        const shimmer = (wave1 + wave2) / 2 * 0.1;
        
        const swampGradient = ctx.createLinearGradient(x, y, x, y + tileSize);
        const opacity1 = 0.85 + shimmer;
        const opacity2 = 0.95 + shimmer;
        swampGradient.addColorStop(0, `rgba(60, 100, 60, ${opacity1})`); // Medium green
        swampGradient.addColorStop(1, `rgba(45, 85, 45, ${opacity2})`); // Slightly darker green
        ctx.fillStyle = swampGradient;
        tileBaseColor = "#3C643C";
      } else if (strongholdInfo) {
        // Stronghold tile - show player color if owned, brown if neutral
        if (terrain >= 0) {
          const baseColor = playerColors[terrain];
          tileBaseColor = baseColor;
          ctx.fillStyle = baseColor;
        } else {
          ctx.fillStyle = "#8B4513"; // Brown for neutral stronghold
          tileBaseColor = "#8B4513";
        }
      } else if (isCity) {
        // City - show player color with shiny gradient if owned, red if neutral
        if (terrain >= 0) {
          // Owned city - use player color with shiny gradient
          const baseColor = playerColors[terrain];
          tileBaseColor = baseColor;
          const gradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize,
            y + tileSize
          );
          // Create shiny effect with lighter and darker shades
          gradient.addColorStop(0, lightenColor(baseColor, 40));
          gradient.addColorStop(0.3, lightenColor(baseColor, 20));
          gradient.addColorStop(0.7, baseColor);
          gradient.addColorStop(1, darkenColor(baseColor, 20));
          ctx.fillStyle = gradient;
        } else {
          // Neutral city - red gradient
          tileBaseColor = "#CD5C5C";
          const gradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize,
            y + tileSize
          );
          gradient.addColorStop(0, "#FF6347"); // Tomato
          gradient.addColorStop(0.3, "#FFB6C1"); // Light pink
          gradient.addColorStop(0.7, "#CD5C5C"); // Indian red
          gradient.addColorStop(1, "#A0522D"); // Sienna
          ctx.fillStyle = gradient;
        }
      } else if (isTower) {
        // Lookout Tower (captured or neutral)
        // Towers keep their blue gradient appearance whether captured or neutral
        tileBaseColor = "#4682B4";
        const gradient = ctx.createLinearGradient(
          x,
          y,
          x + tileSize,
          y + tileSize
        );
        gradient.addColorStop(0, "#4169E1"); // Royal blue
        gradient.addColorStop(0.3, "#87CEEB"); // Sky blue
        gradient.addColorStop(0.7, "#4682B4"); // Steel blue
        gradient.addColorStop(1, "#2F4F4F"); // Dark slate gray
        ctx.fillStyle = gradient;
      } else if (terrain >= 0) {
        // Player owned
        // Check if this tile is in a swamp region
        const isSwampTile = gameState.swamps && gameState.swamps.some(region => region.includes(i));
        
        // Get base player color for this tile
        const baseColor = playerColors[terrain] || emptyColor;
        
        // Check if this is a capital tile
        const isCapital =
          (gameState.capitals &&
            Object.values(gameState.capitals).includes(i)) ||
          discoveredEnemyCapitals.has(i);
        if (isCapital && terrain === playerIndex) {
          // Player's capital gets gold gradient
          tileBaseColor = "#DAA520";
          const gradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize,
            y + tileSize
          );
          gradient.addColorStop(0, "#FFD700"); // Gold
          gradient.addColorStop(0.3, "#FFF8DC"); // Cornsilk (lighter)
          gradient.addColorStop(0.7, "#DAA520"); // Goldenrod
          gradient.addColorStop(1, "#B8860B"); // Dark goldenrod
          ctx.fillStyle = gradient;
        } else if (isCapital) {
          // Enemy capitals get silver gradient
          tileBaseColor = "#A9A9A9";
          const gradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize,
            y + tileSize
          );
          gradient.addColorStop(0, "#C0C0C0"); // Silver
          gradient.addColorStop(0.3, "#F5F5F5"); // White smoke (lighter)
          gradient.addColorStop(0.7, "#A9A9A9"); // Dark gray
          gradient.addColorStop(1, "#808080"); // Gray
          ctx.fillStyle = gradient;
        } else {
          // Regular tiles use player color
          // Darken tiles that have only 1 army
          if (gameState.armies[i] === 1) {
            tileBaseColor = darkenColor(baseColor, 15);
            ctx.fillStyle = tileBaseColor;
          } else {
            tileBaseColor = baseColor;
            ctx.fillStyle = baseColor;
          }
        }
        
        // If this is a swamp tile, add player color dots (like footprints)
        if (isSwampTile) {
          ctx.fillRect(x, y, tileSize, tileSize);
          // Add small dots of player color
          ctx.fillStyle = baseColor;
          const dotSize = tileSize * 0.15;
          const spacing = tileSize * 0.35;
          // Draw 4 dots in a pattern
          ctx.beginPath();
          ctx.arc(x + spacing, y + spacing, dotSize, 0, Math.PI * 2);
          ctx.arc(x + tileSize - spacing, y + spacing, dotSize, 0, Math.PI * 2);
          ctx.arc(x + spacing, y + tileSize - spacing, dotSize, 0, Math.PI * 2);
          ctx.arc(x + tileSize - spacing, y + tileSize - spacing, dotSize, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (
        gameState.capitals &&
        Object.values(gameState.capitals).includes(i)
      ) {
        // Enemy capital on neutral/empty tile (discovered but not currently owned)
        tileBaseColor = "#A9A9A9";
        const gradient = ctx.createLinearGradient(
          x,
          y,
          x + tileSize,
          y + tileSize
        );
        gradient.addColorStop(0, "#C0C0C0"); // Silver
        gradient.addColorStop(0.3, "#F5F5F5"); // White smoke (lighter)
        gradient.addColorStop(0.7, "#A9A9A9"); // Dark gray
        gradient.addColorStop(1, "#808080"); // Gray
        ctx.fillStyle = gradient;
      } else if (discoveredEnemyCapitals.has(i)) {
        // Previously discovered enemy capital (permanently visible)
        tileBaseColor = "#A9A9A9";
        const gradient = ctx.createLinearGradient(
          x,
          y,
          x + tileSize,
          y + tileSize
        );
        gradient.addColorStop(0, "#C0C0C0"); // Silver
        gradient.addColorStop(0.3, "#F5F5F5"); // White smoke (lighter)
        gradient.addColorStop(0.7, "#A9A9A9"); // Dark gray
        gradient.addColorStop(1, "#808080"); // Gray
        ctx.fillStyle = gradient;
      } else if (ghostTerrain >= 0) {
        // Ghost territory from eliminated player
        // Use faded player color for ghost territory
        const ghostColor = playerColors[ghostTerrain];
        if (ghostColor) {
          const rgb = hexToRgb(ghostColor);
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.3)`;
          tileBaseColor = ghostColor;
        } else {
          ctx.fillStyle = emptyColor;
          tileBaseColor = emptyColor;
        }
      } else {
        // Empty
        ctx.fillStyle = emptyColor;
        tileBaseColor = emptyColor;
      }

      ctx.fillRect(x, y, tileSize, tileSize);

      // Add silver inset border for owned cities
      if (isCity && terrain >= 0) {
        const borderWidth = 2;
        ctx.strokeStyle = "#C0C0C0"; // Silver
        ctx.lineWidth = borderWidth;
        ctx.strokeRect(
          x + borderWidth / 2,
          y + borderWidth / 2,
          tileSize - borderWidth,
          tileSize - borderWidth
        );
      }

      // Add shine effect for capitals only (validate terrain and capital data)
      const isAnyCapital =
        gameState.capitals && Object.values(gameState.capitals).includes(i);
      const isDiscoveredEnemyCapital = discoveredEnemyCapitals.has(i);
      if ((isAnyCapital || isDiscoveredEnemyCapital) && terrain !== -2) {
        // Never shine mountains
        const isClientCapital = terrain === playerIndex;

        if (isClientCapital) {
          // Client capital: moderate white shine (has gold background)
          const shineGradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize * 0.6,
            y + tileSize * 0.6
          );
          shineGradient.addColorStop(0, "rgba(255, 255, 255, 0.4)");
          shineGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.fillStyle = shineGradient;
          ctx.fillRect(x, y, tileSize, tileSize);
        } else {
          // Enemy capital or discovered enemy capital: very strong shine with pulsing effect
          const time = Date.now() * 0.003; // Slow pulse
          const pulseIntensity = 0.8 + Math.sin(time) * 0.2; // Pulse between 0.6 and 1.0

          const shineGradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize * 0.6,
            y + tileSize * 0.6
          );
          shineGradient.addColorStop(
            0,
            `rgba(255, 255, 255, ${pulseIntensity})`
          );
          shineGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.fillStyle = shineGradient;
          ctx.fillRect(x, y, tileSize, tileSize);
        }
      } else if ((isCity || isTower) && terrain >= 0) {
        // Captured city/tower tiles shine with owner's color
        const ownerColor = playerColors[terrain];
        if (ownerColor) {
          const rgb = hexToRgb(ownerColor);
          const shineGradient = ctx.createLinearGradient(
            x,
            y,
            x + tileSize * 0.6,
            y + tileSize * 0.6
          );
          shineGradient.addColorStop(
            0,
            `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.3)`
          );
          shineGradient.addColorStop(
            1,
            `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`
          );
          ctx.fillStyle = shineGradient;
          ctx.fillRect(x, y, tileSize, tileSize);
        }
      } else if (isCity || isTower) {
        // Neutral city/tower tiles shine with white
        const shineGradient = ctx.createLinearGradient(
          x,
          y,
          x + tileSize * 0.6,
          y + tileSize * 0.6
        );
        shineGradient.addColorStop(0, "rgba(255, 255, 255, 0.3)");
        shineGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = shineGradient;
        ctx.fillRect(x, y, tileSize, tileSize);
      }

      // Draw icons for special tiles (only for neutral tiles)
      const iconSize = tileSize * 0.6;
      const iconX = x + (tileSize - iconSize) / 2;
      const iconY = y + (tileSize - iconSize) / 2;

      if (strongholdInfo) {
        // Draw stronghold fortress part
        const color = terrain >= 0 ? "#654321" : "#8B4513";
        drawStrongholdPart(ctx, x, y, tileSize, strongholdInfo.partIndex, color);
      } else if (isTower && terrain < 0) {
        // Draw tower icon only on neutral towers
        const towerColor = getContrastColor(65, 105, 225); // Royal blue background
        drawTowerIcon(ctx, iconX, iconY, iconSize, towerColor);
      } else if (isCity && terrain < 0) {
        // Draw city icon only on neutral cities
        const cityColor = getContrastColor(255, 99, 71); // Tomato background
        drawCityIcon(ctx, iconX, iconY, iconSize, cityColor);
      }

      // Draw army count or special tile defense
      if (gameState.armies[i] > 0 && !(isCity || isTower || strongholdInfo)) {
        // Only show army count for non-special tiles
        const rgb = hexToRgb(tileBaseColor);
        ctx.fillStyle = rgb ? getContrastColor(rgb.r, rgb.g, rgb.b) : "black";
        ctx.font = `bold ${Math.max(
          10,
          12 * camera.zoom
        )}px 'Courier New', monospace`;
        ctx.textAlign = "center";
        ctx.fillText(
          gameState.armies[i].toString(),
          x + tileSize / 2,
          y + tileSize / 2 + 3 * camera.zoom
        );
      } else if (
        gameState.armies[i] > 0 &&
        (isCity || isTower || strongholdInfo) &&
        terrain >= 0
      ) {
        // Captured special tiles show army count
        const rgb = hexToRgb(tileBaseColor);
        ctx.fillStyle = rgb ? getContrastColor(rgb.r, rgb.g, rgb.b) : "black";
        ctx.font = `bold ${Math.max(
          10,
          12 * camera.zoom
        )}px 'Courier New', monospace`;
        ctx.textAlign = "center";
        ctx.fillText(
          gameState.armies[i].toString(),
          x + tileSize / 2,
          y + tileSize / 2 + 3 * camera.zoom
        );
      } else if ((isTower || isCity || strongholdInfo) && terrain < 0) {
        // Handle neutral special tile defense display (only when attacked)
        const defenseDisplay = specialTileDefenseDisplay.get(i);

        if (defenseDisplay) {
          if (
            !renderAnimatedNumber(
              ctx,
              x,
              y,
              tileSize,
              camera,
              defenseDisplay,
              false
            )
          ) {
            specialTileDefenseDisplay.delete(i);
          }
        }
      }

      // Handle player attack/defense animations
      const playerDisplay = playerAttackDisplay.get(i);
      if (playerDisplay) {
        if (
          !renderAnimatedNumber(
            ctx,
            x,
            y,
            tileSize,
            camera,
            playerDisplay,
            true
          )
        ) {
          playerAttackDisplay.delete(i);
        }
      }
    }

    // Draw intent path
    if (activeIntent && activeIntent.path.includes(i)) {
      ctx.strokeStyle = "#ff6b6b";
      ctx.lineWidth = 3 * camera.zoom;
      ctx.setLineDash([5 * camera.zoom, 5 * camera.zoom]);
      ctx.strokeRect(x, y, tileSize, tileSize);
      ctx.setLineDash([]);
    }

    // Calculate if this is player's capital (needed for overlay and border)
    const isPlayerCapital =
      playerCapitals.has(playerIndex) && playerCapitals.get(playerIndex) === i;

    // Draw overlay for selected tile
    if (selectedTile === i) {
      const armyCount = gameState.armies[i];
      const canMoveArmies = armyCount > 1;

      if (canMoveArmies || isPlayerCapital) {
        // Gold semi-transparent overlay for tiles that can move
        ctx.fillStyle = "rgba(255, 215, 0, 0.3)"; // Gold with 30% opacity
      } else {
        // Gray semi-transparent overlay for tiles that cannot move
        ctx.fillStyle = "rgba(136, 136, 136, 0.3)"; // Gray with 30% opacity
      }
      ctx.fillRect(x, y, tileSize, tileSize);
    }

    // Draw border - only current player's capital gets persistent border
    const isSelected = selectedTile === i;

    if (isPlayerCapital) {
      // Only current player's capital gets special border
      if (isSelected) {
        const armyCount = gameState.armies[i];
        const canMoveArmies = armyCount > 1;
        ctx.strokeStyle =
          canMoveArmies || isPlayerCapital ? "#ffd700" : "#888888";
      } else {
        ctx.strokeStyle = "#FFF";
      }
      ctx.lineWidth = isSelected ? 3 * camera.zoom : 2 * camera.zoom;
    } else {
      // Regular tiles (including enemy capitals) only get border when selected
      if (isSelected) {
        const armyCount = gameState.armies[i];
        const canMoveArmies = armyCount > 1;
        ctx.strokeStyle = canMoveArmies ? "#ffd700" : "#888888";
      } else {
        ctx.strokeStyle = "#FFF";
      }
      ctx.lineWidth = isSelected ? 3 * camera.zoom : 1 * camera.zoom;
    }
    ctx.strokeRect(x, y, tileSize, tileSize);

    // Add glow effect for selected tile
    if (selectedTile === i) {
      const armyCount = gameState.armies[i];
      const canMoveArmies = armyCount > 1;
      if (isPlayerCapital) {
        // Bright gold for tiles that can move armies
        ctx.shadowColor = "#ffed4e"; // Brighter gold
      } else if (!canMoveArmies) {
        // Gray for tiles that cannot move armies
        ctx.shadowColor = "#888888"; // Clear gray
      }
      ctx.shadowBlur = 10 * camera.zoom;
      ctx.strokeRect(x, y, tileSize, tileSize);
      ctx.shadowBlur = 0;
    }
  }

  // Draw stronghold defense numbers in center of neutral strongholds
  if (gameState.strongholds) {
    gameState.strongholds.forEach((stronghold) => {
      if (stronghold.owner === -1 && stronghold.defense > 0) {
        // Calculate center position between the 4 tiles
        const topLeft = stronghold.tiles[0];
        const row = Math.floor(topLeft / gameState.width);
        const col = topLeft % gameState.width;
        
        const centerX = (col * 35 + 35) * camera.zoom; // Between left and right tiles
        const centerY = (row * 35 + 35) * camera.zoom; // Between top and bottom tiles
        
        // Check if center is visible
        if (
          centerX >= camera.x &&
          centerX <= camera.x + canvas.width &&
          centerY >= camera.y &&
          centerY <= camera.y + canvas.height
        ) {
          ctx.fillStyle = "#FFFFFF";
          ctx.strokeStyle = "#000000";
          ctx.lineWidth = 3;
          ctx.font = `bold ${Math.max(16, 20 * camera.zoom)}px 'Courier New', monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          
          const text = stronghold.defense.toString();
          ctx.strokeText(text, centerX, centerY);
          ctx.fillText(text, centerX, centerY);
        }
      }
    });
  }

  // Restore context
  ctx.restore();

  // Debug overlay
  // drawDebugInfo();
}

function drawDebugInfo() {
  if (!gameState) return;

  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.fillRect(10, 10, 250, 180);

  ctx.fillStyle = "white";
  ctx.font = "12px monospace";
  ctx.textAlign = "left";

  const mapWidth = gameState.width * 35 * camera.zoom;
  const mapHeight = gameState.height * 35 * camera.zoom;

  const lines = [
    `Screen: ${window.innerWidth}x${window.innerHeight}`,
    `Canvas: ${canvas.width}x${canvas.height}`,
    `Map: ${mapWidth.toFixed(0)}x${mapHeight.toFixed(0)}`,
    `Grid: ${gameState.width}x${gameState.height}`,
    `Zoom: ${camera.zoom.toFixed(2)}`,
    `Camera: ${camera.x.toFixed(0)}, ${camera.y.toFixed(0)}`,
    `Target: ${camera.targetX.toFixed(0)}, ${camera.targetY.toFixed(0)}`,
    `Selected: ${selectedTile || "none"}`,
    `Tile Size: ${(35 * camera.zoom).toFixed(1)}px`,
    `Press 'D' to copy debug info`,
  ];

  lines.forEach((line, i) => {
    ctx.fillText(line, 20, 30 + i * 15);
  });

  ctx.restore();
}

function drawGameEndOverlay() {
  const gameEndText = document.getElementById("gameEndText");
  if (!gameEndText || !gameEndText.textContent) return;

  // Semi-transparent overlay
  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Main message
  ctx.fillStyle = gameEndText.style.color || "#fff";
  ctx.font = "bold 48px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Add text shadow for better visibility
  ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 2;

  ctx.fillText(gameEndText.textContent, canvas.width / 2, canvas.height / 2);

  // Reset shadow
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  // Subtitle
  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  ctx.font = "24px Arial";
  ctx.fillText(
    "Click anywhere to continue viewing",
    canvas.width / 2,
    canvas.height / 2 + 60
  );
}

function closeGameEndModal() {
  document.getElementById("gameEndModal").style.display = "none";
}

function showGameOverWithStats(winnerName, gameData) {
  const overlay = document.getElementById("gameOverlay");
  const preGameContent = document.getElementById("preGameContent");
  const gameOverContent = document.getElementById("gameOverContent");
  const winnerText = document.getElementById("overlayWinnerText");
  const gameStats = document.getElementById("gameStats");

  // Hide pre-game content, show game over content
  preGameContent.style.display = "none";
  gameOverContent.style.display = "block";

  winnerText.textContent = `The winner is ${winnerName}!`;

  // Generate game statistics
  const stats = calculatePlayerStats();
  const finalStats = players
    .map((player, index) => ({
      ...player,
      index,
      ...stats[index],
    }))
    .sort((a, b) => b.tiles + b.armies - (a.tiles + a.armies));

  gameStats.textContent = "";
  const statsTitle = document.createElement("h3");
  statsTitle.textContent = "Final Statistics (visible tiles)";
  gameStats.appendChild(statsTitle);
  const grid = document.createElement("div");
  grid.className = "stats-grid";
  finalStats.forEach((player, rank) => {
    const row = document.createElement("div");
    row.className = "player-final-stats";
    row.style.borderLeft = "4px solid " + (playerColors[player.index] || "#888");
    const rankEl = document.createElement("div"); rankEl.className = "rank"; rankEl.textContent = "#" + (rank + 1);
    const nameEl = document.createElement("div"); nameEl.className = "player-name"; nameEl.textContent = player.username;
    const scoreEl = document.createElement("div"); scoreEl.className = "player-score";
    scoreEl.textContent = player.tiles + " territories \u2022 " + player.armies + " armies";
    row.append(rankEl, nameEl, scoreEl);
    grid.appendChild(row);
  });
  gameStats.appendChild(grid);
  const info = document.createElement("div");
  info.className = "game-info";
  const dur = document.createElement("p");
  dur.textContent = "Game Duration: " + (gameState?.turn || 0) + " turns";
  info.appendChild(dur);
  gameStats.appendChild(info);

  overlay.style.display = "flex";
}

function showGameEndModal(winnerName, winnerIndex) {
  const modal = document.getElementById("gameEndModal");
  const winnerText = document.getElementById("winnerText");
  const gameEndMessage = document.getElementById("gameEndMessage");

  // Check if current player won by comparing usernames instead of indices
  const didIWin = winnerName === lastUsername;

  if (didIWin) {
    winnerText.textContent = "🎉 Victory! 🎉";
    winnerText.style.color = "#4CAF50";
    gameEndMessage.textContent =
      "Congratulations! You have conquered the battlefield!";
  } else {
    winnerText.textContent = "💀 Defeat 💀";
    winnerText.style.color = "#f44336";
    gameEndMessage.textContent = `${winnerName} has conquered the battlefield. Better luck next time!`;
  }

  modal.style.display = "flex";
}

canvas.addEventListener("click", (e) => {
  if (!gameState || playerIndex < 0 || isDragging) return;

  const rect = canvas.getBoundingClientRect();
  // Account for potential device pixel ratio scaling
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const screenX = (e.clientX - rect.left) * scaleX;
  const screenY = (e.clientY - rect.top) * scaleY;

  // Convert screen coordinates to world coordinates (accounting for zoom and camera)
  const worldX = (screenX + camera.x) / camera.zoom;
  const worldY = (screenY + camera.y) / camera.zoom;

  // Calculate tile coordinates using base tile size
  const col = Math.floor(worldX / 35);
  const row = Math.floor(worldY / 35);

  // Bounds checking to prevent out-of-bounds tile access
  if (col < 0 || col >= gameState.width || row < 0 || row >= gameState.height) {
    return;
  }

  const tileIndex = row * gameState.width + col;

  // Alt/Shift+click: activate tile without intent (check this FIRST)
  if (e.altKey || e.shiftKey) {
    if (gameState.terrain[tileIndex] === playerIndex) {
      setSelectedTile(tileIndex);
    } else {
      setSelectedTile(null);
    }
    return;
  }

  // Clicking selected tile again deselects it (check BEFORE auto-selection)
  if (selectedTile === tileIndex) {
    setSelectedTile(null);
    return;
  }

  // Check if selected tile can launch intent (has armies to move and is owned by player)
  let canLaunchIntent =
    selectedTile !== null &&
    gameState.terrain[selectedTile] === playerIndex &&
    gameState.armies[selectedTile] > 1;

  if (selectedTile === null || !canLaunchIntent) {
    // No active tile OR insufficient armies: try to auto-select if clicking non-owned target
    if (gameState.terrain[tileIndex] === playerIndex) {
      setSelectedTile(tileIndex);
    } else {
      // Clicking non-owned target with no valid source - auto-select best source
      const autoSource = findBestIntentSource(tileIndex);
      if (autoSource !== null) {
        selectedTile = autoSource;
        setSelectedTile(autoSource);
        canLaunchIntent = true;
        // Continue to launch intent below
      } else {
        return;
      }
    }
  }

  // There is an active tile with valid source
  const isClickingOwnedTile = gameState.terrain[tileIndex] === playerIndex;
  const isClickingAdjacent = isAdjacent(selectedTile, tileIndex);

  // Now handle the click based on selection
  if (isClickingAdjacent) {
    // Adjacent click: launch intent (move/attack)
    activeIntent = null;
    attemptMove(selectedTile, tileIndex);
  } else if (!canLaunchIntent) {
    // Can't launch and no auto-source worked: just change selection
    if (isClickingOwnedTile) {
      setSelectedTile(tileIndex);
    } else {
      setSelectedTile(null);
    }
  } else {
    // Non-adjacent click with valid source: launch intent
    activeIntent = null;

    const path = findPath(selectedTile, tileIndex);
    if (path && path.length > 0) {
      activeIntent = {
        fromTile: selectedTile,
        targetTile: tileIndex,
        path: path,
        currentStep: 0,
      };
    }
  }
});

// Right-click handler for activation without intent
canvas.addEventListener("contextmenu", (e) => {
  // Prevent default context menu
  e.preventDefault();

  // If we don't have game state or player, do nothing
  if (!gameState || playerIndex < 0) {
    return;
  }

  // If we actually panned (not just a click), don't activate a tile
  if (hasPanned) {
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const screenX = (e.clientX - rect.left) * scaleX;
  const screenY = (e.clientY - rect.top) * scaleY;

  const worldX = (screenX + camera.x) / camera.zoom;
  const worldY = (screenY + camera.y) / camera.zoom;

  const col = Math.floor(worldX / 35);
  const row = Math.floor(worldY / 35);

  if (col < 0 || col >= gameState.width || row < 0 || row >= gameState.height) {
    e.preventDefault();
    return;
  }

  const tileIndex = row * gameState.width + col;

  // Right-click activates tile without launching intent (only works on visible owned tiles)
  if (
    visibleTiles.has(tileIndex) &&
    gameState.terrain[tileIndex] === playerIndex
  ) {
    setSelectedTile(tileIndex);
  } else if (visibleTiles.has(tileIndex)) {
    setSelectedTile(null);
  }
});

// Camera controls
canvas.addEventListener("mousedown", (e) => {
  // Allow panning with right-click, middle-click, or Shift+left-click
  if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
    isDragging = true;
    hasPanned = false; // Reset pan tracking
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    canvas.style.cursor = "grabbing";
    e.preventDefault(); // Prevent context menu and selection
  }
});

canvas.addEventListener("mousemove", (e) => {
  // Update cursor based on dragging state or shift key
  if (isDragging) {
    canvas.style.cursor = "grabbing";
  } else if (e.shiftKey) {
    canvas.style.cursor = "grab";
  } else {
    canvas.style.cursor = "default";
  }

  // Pan if we're dragging
  if (isDragging) {
    const deltaX = e.clientX - lastMouseX;
    const deltaY = e.clientY - lastMouseY;

    // Mark as panned if we actually moved
    if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
      hasPanned = true;
    }

    camera.x -= deltaX;
    camera.y -= deltaY;
    camera.targetX = camera.x;
    camera.targetY = camera.y;

    lastMouseX = e.clientX;
    lastMouseY = e.clientY;

    if (!panAnimationFrame) {
      panAnimationFrame = requestAnimationFrame(() => {
        drawGame();
        panAnimationFrame = null;
      });
    }
  } else if (isDragging && !e.shiftKey) {
    // Stop dragging if shift is released
    isDragging = false;
    canvas.style.cursor = "default";
  }
});

canvas.addEventListener("mouseup", () => {
  isDragging = false;
  hasPanned = false;
  // Reset cursor based on current shift state
  canvas.style.cursor = "default";
});

document.addEventListener("keyup", (e) => {
  if (e.key === "Shift" && !isDragging) {
    canvas.style.cursor = "default";
  }
});

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();

  if (!gameState) return;

  // Calculate dynamic minimum zoom to fit entire map
  const calculatedMinZoom = calculateMinZoom();

  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  // World coordinates before zoom (accounting for current camera position)
  const worldX = (mouseX + camera.x) / camera.zoom;
  const worldY = (mouseY + camera.y) / camera.zoom;

  // Much reduced sensitivity: finer zoom control
  const zoomFactor = e.deltaY > 0 ? 0.98 : 1.02;
  const newZoom = Math.max(
    calculatedMinZoom,
    Math.min(camera.maxZoom, camera.zoom * zoomFactor)
  );

  if (newZoom !== camera.zoom) {
    camera.zoom = newZoom;

    // Adjust camera to keep mouse position fixed
    camera.x = worldX * camera.zoom - mouseX;
    camera.y = worldY * camera.zoom - mouseY;

    camera.targetX = camera.x;
    camera.targetY = camera.y;

    drawGame();
  }
});

// Enhanced mobile touch handling
let touches = [];
let lastPanX = 0;
let lastPanY = 0;
let touchStartTime = 0;
let touchStartPos = null;
let longPressTimer = null;
let isLongPress = false;
let isPanning = false;
let isZooming = false;

const LONG_PRESS_DURATION = 500; // ms
const TOUCH_MOVE_THRESHOLD = 10; // pixels

canvas.addEventListener("touchstart", (e) => {
  touches = Array.from(e.touches);
  touchStartTime = Date.now();
  isLongPress = false;
  isPanning = false;
  isZooming = false;

  if (touches.length === 1) {
    // Single touch - prepare for potential tap, long press, or pan
    const rect = canvas.getBoundingClientRect();
    const touch = touches[0];
    // Account for potential device pixel ratio scaling
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    touchStartPos = {
      x: (touch.clientX - rect.left) * scaleX,
      y: (touch.clientY - rect.top) * scaleY,
    };
    lastPanX = touchStartPos.x;
    lastPanY = touchStartPos.y;

    // Start long press timer
    longPressTimer = setTimeout(() => {
      if (!isPanning && !isZooming && touches.length === 1) {
        isLongPress = true;
        // Provide haptic feedback if available
        if (navigator.vibrate) {
          navigator.vibrate(50);
        }
      }
    }, LONG_PRESS_DURATION);
  } else if (touches.length === 2) {
    // Two touches - prepare for pinch zoom
    clearTimeout(longPressTimer);
    isZooming = true;
  }

  // Don't preventDefault to allow click events for short taps
});

canvas.addEventListener("touchmove", (e) => {
  if (!gameState) return;

  const newTouches = Array.from(e.touches);

  if (touches.length === 1 && newTouches.length === 1) {
    const rect = canvas.getBoundingClientRect();
    // Account for potential device pixel ratio scaling
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const currentX = (newTouches[0].clientX - rect.left) * scaleX;
    const currentY = (newTouches[0].clientY - rect.top) * scaleY;

    // Check if we've moved enough to start panning
    const moveDistance = Math.hypot(
      currentX - touchStartPos.x,
      currentY - touchStartPos.y
    );

    if (moveDistance > TOUCH_MOVE_THRESHOLD) {
      isPanning = true;
      clearTimeout(longPressTimer);
      e.preventDefault(); // Prevent scrolling and other default behaviors

      const deltaX = currentX - lastPanX;
      const deltaY = currentY - lastPanY;

      camera.x -= deltaX;
      camera.y -= deltaY;
      camera.targetX = camera.x;
      camera.targetY = camera.y;

      lastPanX = currentX;
      lastPanY = currentY;
      
      if (!panAnimationFrame) {
        panAnimationFrame = requestAnimationFrame(() => {
          drawGame();
          panAnimationFrame = null;
        });
      }
    }
  } else if (touches.length === 2 && newTouches.length === 2) {
    // Pinch zoom
    e.preventDefault();
    isZooming = true;
    clearTimeout(longPressTimer);

    const oldDistance = Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY
    );
    const newDistance = Math.hypot(
      newTouches[0].clientX - newTouches[1].clientX,
      newTouches[0].clientY - newTouches[1].clientY
    );

    const zoomFactor = newDistance / oldDistance;
    const calculatedMinZoom = calculateMinZoom();

    camera.zoom = Math.max(
      calculatedMinZoom,
      Math.min(camera.maxZoom, camera.zoom * zoomFactor)
    );
    drawGame();
  }

  touches = newTouches;
});

canvas.addEventListener("touchend", (e) => {
  const touchEndTime = Date.now();
  const touchDuration = touchEndTime - touchStartTime;

  clearTimeout(longPressTimer);

  // If it was a short tap (not panning, not zooming, not long press)
  if (
    !isPanning &&
    !isZooming &&
    touchDuration < LONG_PRESS_DURATION &&
    touchStartPos
  ) {
    // Simulate a click event with better touch handling
    handleTouchTap(touchStartPos.x, touchStartPos.y, false);
  } else if (isLongPress && touchStartPos) {
    // Handle long press as activation-only (like Alt/Shift+click)
    handleTouchTap(touchStartPos.x, touchStartPos.y, true);
  }

  touches = Array.from(e.touches);

  // Reset state
  if (touches.length === 0) {
    isPanning = false;
    isZooming = false;
    isLongPress = false;
    touchStartPos = null;
  }
});

function handleTouchTap(x, y, isActivationOnly) {
  if (!gameState || playerIndex < 0) return;

  // Convert touch coordinates to world coordinates (accounting for zoom and camera)
  const worldX = (x + camera.x) / camera.zoom;
  const worldY = (y + camera.y) / camera.zoom;

  // Calculate tile coordinates using base tile size
  const col = Math.floor(worldX / 35);
  const row = Math.floor(worldY / 35);

  // Bounds checking to prevent out-of-bounds tile access
  if (col < 0 || col >= gameState.width || row < 0 || row >= gameState.height) {
    return;
  }

  const tileIndex = row * gameState.width + col;

  if (selectedTile === null) {
    // No active tile: clicking owned tile makes it active, otherwise no action
    if (gameState.terrain[tileIndex] === playerIndex) {
      setSelectedTile(tileIndex);
    }
  } else {
    // There is an active tile
    if (isActivationOnly) {
      // Long press: only activate clicked tile (no launched intent)
      if (gameState.terrain[tileIndex] === playerIndex) {
        setSelectedTile(tileIndex);
      } else {
        setSelectedTile(null);
      }
    } else if (isAdjacent(selectedTile, tileIndex)) {
      // Adjacent tap: launch intent (move/attack)
      activeIntent = null; // Clear any existing intent
      attemptMove(selectedTile, tileIndex);
    } else {
      // Non-adjacent tap: launch intent if visible, otherwise no action
      if (gameState.armies[selectedTile] > 1) {
        // Regular tap: Start intent-based movement
        activeIntent = null; // Clear any existing intent first

        const path = findPath(selectedTile, tileIndex);
        if (path && path.length > 0) {
          activeIntent = {
            fromTile: selectedTile,
            targetTile: tileIndex,
            path: path,
            currentStep: 0,
          };
        }
      }
    }
  }
}

canvas.style.cursor = "grab";

function isAdjacent(from, to) {
  const fromRow = Math.floor(from / gameState.width);
  const fromCol = from % gameState.width;
  const toRow = Math.floor(to / gameState.width);
  const toCol = to % gameState.width;

  const rowDiff = Math.abs(fromRow - toRow);
  const colDiff = Math.abs(fromCol - toCol);

  return (rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1);
}

// Manhattan distance helper for source selection
function manhattanDistance(from, to) {
  if (!gameState) return Infinity;
  const fromRow = Math.floor(from / gameState.width);
  const fromCol = from % gameState.width;
  const toRow = Math.floor(to / gameState.width);
  const toCol = to % gameState.width;
  return Math.abs(fromRow - toRow) + Math.abs(fromCol - toCol);
}

// Find best source tile for intent when current selection is invalid
function findBestIntentSource(targetTile) {
  if (!gameState || playerIndex < 0) return null;

  const playerCapital = gameState.capitals?.[playerIndex];

  // Scoring system: prefer farther sources with more armies
  // Score = (distance * 1.0) + (armies * 0.5)
  // This means distance is weighted more heavily, but army count still matters

  let bestTile = null;
  let bestScore = -1;
  let bestIsCity = false;

  // Check all owned tiles with armies (excluding capital for now)
  for (let i = 0; i < gameState.terrain.length; i++) {
    if (
      gameState.terrain[i] === playerIndex &&
      gameState.armies[i] > 1 &&
      i !== playerCapital // Prefer non-capital sources
    ) {
      const dist = manhattanDistance(i, targetTile);
      const armies = gameState.armies[i];
      const isCity = gameState.cities?.includes(i);

      // Calculate score with city bonus
      // Cities get a 20% distance bonus to prefer them over regular tiles
      let score = dist * (isCity ? 1.2 : 1.0) + armies * 0.5;

      // If this tile has a better score, or same score but is a city, prefer it
      if (score > bestScore || (score === bestScore && isCity && !bestIsCity)) {
        bestScore = score;
        bestTile = i;
        bestIsCity = isCity;
      }
    }
  }

  // If no other source found, use capital as fallback (better for early game)
  if (bestTile === null && playerCapital >= 0) {
    if (
      gameState.terrain[playerCapital] === playerIndex &&
      gameState.armies[playerCapital] > 1
    ) {
      bestTile = playerCapital;
    }
  }

  return bestTile;
}

// Weighted pathfinding for intent-based movement with preferences
function findPath(from, to) {
  if (!gameState) return null;

  const queue = [{ tile: from, path: [from], cost: 0 }];
  const visited = new Map([[from, 0]]); // tile -> best cost

  while (queue.length > 0) {
    // Sort queue by cost (simple priority queue)
    queue.sort((a, b) => a.cost - b.cost);
    const { tile, path, cost } = queue.shift();

    if (tile === to) {
      return path.slice(1); // Remove starting tile
    }

    // Check all adjacent tiles
    const row = Math.floor(tile / gameState.width);
    const col = tile % gameState.width;

    const neighbors = [
      { r: row - 1, c: col }, // up
      { r: row + 1, c: col }, // down
      { r: row, c: col - 1 }, // left
      { r: row, c: col + 1 }, // right
    ];

    for (const { r, c } of neighbors) {
      if (r < 0 || r >= gameState.height || c < 0 || c >= gameState.width)
        continue;

      const neighborTile = r * gameState.width + c;

      // Skip mountains (terrain -2)
      if (
        visibleTiles.has(neighborTile) &&
        gameState.terrain[neighborTile] === -2
      )
        continue;

      // Calculate movement cost with preferences
      let moveCost = 1; // Base cost

      // Special handling for target tile - always allow pathing to it
      if (neighborTile === to) {
        moveCost = 1; // Normal cost to reach target
      } else if (visibleTiles.has(neighborTile)) {
        // Check for avoidance (but never avoid target)
        if (
          (gameState.lookoutTowers?.includes(neighborTile) &&
            gameState.terrain[neighborTile] !== playerIndex) ||
          (gameState.cities?.includes(neighborTile) &&
            gameState.terrain[neighborTile] !== playerIndex) ||
          gameState.capitals?.includes(neighborTile)
        ) {
          moveCost = 3; // Higher cost to avoid
        }
        // Prefer owned territory (lower cost)
        else if (gameState.terrain[neighborTile] === playerIndex) {
          moveCost = 0.5;
        }
        // Neutral/enemy territory has normal cost
        else {
          moveCost = 1;
        }
      }
      // Unknown territory (fog) has slightly higher cost
      else {
        moveCost = 1.2;
      }

      const newCost = cost + moveCost;

      // Only proceed if we haven't visited or found a better path
      if (!visited.has(neighborTile) || visited.get(neighborTile) > newCost) {
        visited.set(neighborTile, newCost);
        queue.push({
          tile: neighborTile,
          path: [...path, neighborTile],
          cost: newCost,
        });
      }
    }
  }

  return null; // No path found
}

function calculatePlayerStats() {
  if (!gameState) return {};

  const stats = {};
  players.forEach((player, index) => {
    // Use elimination stats for eliminated players, otherwise calculate current stats
    if (player.eliminated && player.eliminationStats) {
      stats[index] = {
        tiles: player.eliminationStats.territories,
        armies: player.eliminationStats.armies,
      };
    } else {
      stats[index] = { tiles: 0, armies: 0 };
    }
  });

  // Only calculate current stats for non-eliminated players
  for (let i = 0; i < gameState.terrain.length; i++) {
    const owner = gameState.terrain[i];
    if (owner >= 0 && stats[owner] && !players[owner]?.eliminated) {
      stats[owner].tiles++;
      stats[owner].armies += gameState.armies[i];
    }
  }

  return stats;
}

function updatePlayersList() {
  const playersDiv = document.getElementById("players");
  const playersList = document.querySelector(".players-list");
  const numberOfPlayers = document.querySelector("#numberOfPlayers");
  playersDiv.innerHTML = "";
  const stats = calculatePlayerStats();

  numberOfPlayers.innerText = ` (${players.length || 0})`;

  // Show/hide players list and mobile game stats based on whether there are players
  // Check players array directly since stats might be empty before game starts
  if (!players || players.length === 0) {
    playersList.classList.add("empty");
    return;
  } else {
    playersList.classList.remove("empty");
  }

  // Create table
  const table = document.createElement("table");
  table.className = "players-table";

  // Create header
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");

  const headers = gameStarted
    ? ["Player", "Tiles", "Armies", "Density", "Total"]
    : ["Player"];
  if (isHost && !gameStarted) {
    headers.push("Actions");
  }

  headers.forEach((headerText) => {
    const th = document.createElement("th");
    th.textContent = headerText;
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  // Create body
  const tbody = document.createElement("tbody");

  // Create sorted player list by performance (tiles + armies)
  const sortedPlayers = players
    .map((player, index) => ({
      ...player,
      index,
      stats: stats[index] || { tiles: 0, armies: 0 },
      score: (stats[index]?.tiles || 0) + (stats[index]?.armies || 0),
    }))
    .sort((a, b) => b.score - a.score);

  sortedPlayers.forEach((player) => {
    const row = document.createElement("tr");
    row.style.color = playerColors[player.index] || "black";

    if (player.eliminated) {
      row.classList.add("eliminated-player");
    }

    if (player.index === playerIndex) {
      row.classList.add("current-player");
    }

    // Player name cell
    const nameCell = document.createElement("td");
    const playerSocketId = playerSocketMap.get(player.index);
    const isHostPlayer = playerSocketId === hostSocketId;
    nameCell.textContent =
      (isHostPlayer && !player.isBot ? "👑 " : "") + player.username;

    if (player.isBot) {
      const botTag = document.createElement("span");
      botTag.textContent = " [BOT]";
      botTag.className = "bot-tag";
      nameCell.appendChild(botTag);
    }

    if (player.eliminated) {
      nameCell.textContent += " (eliminated)";
    } else if (player.disconnected) {
      nameCell.textContent += " (disconnected)";
    }

    row.appendChild(nameCell);

    // Tiles cell
    if (headers.includes("Tiles")) {
      const tilesCell = document.createElement("td");
      tilesCell.textContent = gameStarted ? player.stats.tiles : "-";
      tilesCell.style.textAlign = "center";
      row.appendChild(tilesCell);
    }

    // Armies cell
    if (headers.includes("Armies")) {
      const armiesCell = document.createElement("td");
      armiesCell.textContent = gameStarted ? player.stats.armies : "-";
      armiesCell.style.textAlign = "center";
      row.appendChild(armiesCell);
    }

    // Density cell
    if (headers.includes("Density")) {
      const densityCell = document.createElement("td");
      const density =
        player.stats.tiles > 0
          ? (player.stats.armies / player.stats.tiles).toFixed(1)
          : "0.0";
      densityCell.textContent = gameStarted ? density : "-";
      densityCell.style.textAlign = "center";
      densityCell.style.fontWeight = "bold";
      row.appendChild(densityCell);
    }

    // Total cell
    if (headers.includes("Total")) {
      const totalCell = document.createElement("td");
      totalCell.textContent = gameStarted ? player.score : "-";
      totalCell.style.textAlign = "center";
      totalCell.style.fontWeight = "bold";
      row.appendChild(totalCell);
    }

    // Actions cell (only for host viewing non-bot human players when game not started)
    if (isHost && !gameStarted) {
      const actionsCell = document.createElement("td");
      if (player.isBot) {
        const kickBtn = document.createElement("button");
        kickBtn.textContent = "Kick";
        kickBtn.className = "transfer-btn kick-bot-btn";
        kickBtn.title = "Remove this bot from the game";
        kickBtn.onclick = (
          (botId) => () =>
            kickBot(botId)
        )(player.index);
        actionsCell.appendChild(kickBtn);
      } else if (player.index !== playerIndex) {
        const transferBtn = document.createElement("button");
        transferBtn.textContent = "Make Host";
        transferBtn.className = "transfer-btn";
        transferBtn.title = "Transfer host to this player";
        transferBtn.onclick = () => transferHost(player.index);
        actionsCell.appendChild(transferBtn);
      }
      row.appendChild(actionsCell);
    }

    tbody.appendChild(row);
  });

  table.appendChild(tbody);
  playersDiv.appendChild(table);

  // Create mobile list
  const mobileList = document.getElementById("playersMobile");

  if (!mobileList) {
    console.error("Mobile list element not found!");
    return;
  }

  mobileList.innerHTML = "";

  if (sortedPlayers.length > 0) {
    const statTypes = [
      { key: "tiles", label: "Tiles" },
      { key: "armies", label: "Armies" },
      { key: "density", label: "Density" },
      { key: "total", label: "Total" },
    ];

    statTypes.forEach((statType) => {
      const statGroup = document.createElement("li");
      statGroup.className = "stat-group";

      const title = document.createElement("div");
      title.className = "stat-title";
      title.textContent = statType.label;
      statGroup.appendChild(title);

      sortedPlayers.forEach((player) => {
        const playerStat = document.createElement("div");
        playerStat.className = "player-stat";

        if (player.index === playerIndex) {
          playerStat.classList.add("current-player");
        }

        if (player.eliminated) {
          playerStat.classList.add("eliminated-player");
        }

        const playerName = document.createElement("span");
        playerName.textContent =
          player.username + (player.isBot ? " [BOT]" : "");
        playerName.style.color = playerColors[player.index] || "black";

        const statValue = document.createElement("span");
        if (!gameStarted) {
          statValue.textContent = "-";
        } else {
          if (statType.key === "density") {
            const density =
              player.stats.tiles > 0
                ? (player.stats.armies / player.stats.tiles).toFixed(1)
                : "0.0";
            statValue.textContent = density;
          } else if (statType.key === "total") {
            statValue.textContent = player.score;
          } else {
            statValue.textContent = player.stats[statType.key];
          }
        }

        playerStat.appendChild(playerName);
        playerStat.appendChild(statValue);
        statGroup.appendChild(playerStat);
      });

      mobileList.appendChild(statGroup);
    });
  }

  // Update button visibility after updating players list
  updateButtonVisibility();
}

function transferHost(targetPlayerIndex) {
  const targetSocketId = playerSocketMap.get(targetPlayerIndex.toString());
  if (targetSocketId) {
    socket.emit("transfer_host", roomId, targetSocketId);
  } else {
    console.error("No socket ID found for player index:", targetPlayerIndex);
  }
}

function kickBot(botUserId) {
  showModal({
    title: "Kick Bot",
    message: "Are you sure you want to remove this bot from the game?",
    confirmText: "Kick Bot",
    confirmClass: "danger",
    onConfirm: () => {
      socket.emit("kick_bot", roomId, botUserId);
    },
  });
}

// Button handlers
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("joinBtn").addEventListener("click", joinAsPlayer);
  document.getElementById("leaveBtn").addEventListener("click", leaveGame);
  document.getElementById("abandonBtn").addEventListener("click", abandonGame);
  document
    .getElementById("endBotGameBtn")
    .addEventListener("click", endBotGame);
  document
    .getElementById("overlayStartBtn")
    .addEventListener("click", startGame);
  document.getElementById("startBtn").addEventListener("click", startGame);
  document
    .getElementById("overlayStartBtn2")
    .addEventListener("click", startGame);
  document.getElementById("copyUrlBtn").addEventListener("click", copyGameUrl);

  // Bot invite buttons
  const blobBtn = document.getElementById("inviteBlobBtn");
  const arrowBtn = document.getElementById("inviteArrowBtn");
  const spiralBtn = document.getElementById("inviteSpiralBtn");

  if (blobBtn) {
    blobBtn.addEventListener("click", () => inviteBot("blob"));
  } else {
    console.error("Blob button not found");
  }

  if (arrowBtn) {
    arrowBtn.addEventListener("click", () => inviteBot("arrow"));
  } else {
    console.error("Arrow button not found");
  }

  if (spiralBtn) {
    spiralBtn.addEventListener("click", () => inviteBot("spiral"));
  } else {
    console.warn("Spiral bot button not found");
  }

  const titanBtn = document.getElementById("inviteTitanBtn");
  if (titanBtn) {
    titanBtn.addEventListener("click", () => inviteBot("titan"));
  } else {
    console.warn("Titan bot button not found");
  }

  // Chat functionality
  document
    .getElementById("sendChatBtn")
    .addEventListener("click", sendChatMessage);
  document.getElementById("chatInput").addEventListener("keypress", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });

  // PWA Install functionality
  let deferredPrompt;

  // Handle install prompt
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;

    // Only show prompt if game not started and not already prompted for any game
    if (!gameStarted && !localStorage.getItem("pwa-install-prompted")) {
      document.getElementById("installBtn").style.display = "inline-block";
    }
  });

  document.getElementById("installBtn").addEventListener("click", async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const result = await deferredPrompt.userChoice;
      localStorage.setItem("pwa-install-prompted", "true");
      document.getElementById("installBtn").style.display = "none";
      deferredPrompt = null;
    }
  });
});

function joinAsPlayer() {
  if (playerIndex >= 0) return;

  const username = document.getElementById("usernameInput").value.trim();
  if (!username) {
    alert("Please enter a username");
    document.getElementById("usernameInput").focus();
    return;
  }

  lastUsername = username; // Remember this username
  
  // Reuse or create persistent userId
  currentUserId = localStorage.getItem("userId");
  if (!currentUserId) {
    currentUserId = "human_" + Date.now();
    localStorage.setItem("userId", currentUserId);
  }
  
  socket.emit("set_username", currentUserId, username);
  socket.emit("join_private", roomId, currentUserId, localStorage.getItem("fogReconnect:" + roomId) || undefined);
}

function leaveGame() {
  if (playerIndex < 0 || gameStarted) return;

  // Emit leave event to server with current user ID
  socket.emit("leave_game", roomId, currentUserId);

  // Reset player state
  playerIndex = -1;
  selectedTile = null;
  isHost = false;
  currentUserId = "";
  clearState(); // Clear discovered state

  updateButtonVisibility();
}

function abandonGame() {
  if (playerIndex < 0 || !gameStarted) return;

  showModal({
    title: "Abandon Game",
    message:
      "Are you sure you want to abandon the game? This will eliminate you and make you a viewer.",
    confirmText: "Abandon",
    confirmClass: "danger",
    onConfirm: () => {
      socket.emit("abandon_game", roomId, currentUserId);
    },
  });
}

function endBotGame() {
  showModal({
    title: "End Bot Game",
    message: "Are you sure you want to end this bot-only game?",
    confirmText: "End Game",
    confirmClass: "danger",
    onConfirm: () => {
      socket.emit("end_bot_game", roomId);
    },
  });
}

function startGame() {
  const elementsHiddenOutsideGame =
    document.querySelectorAll(".hideOutsideGame");
  for (const element of elementsHiddenOutsideGame) {
    element.classList.remove("hidden");
  }
  socket.emit("set_force_start", roomId, true);
  closeMobileControls();
}

function copyGameUrl() {
  navigator.clipboard
    .writeText(window.location.href)
    .then(() => {
      showToast("URL copied!", "success");
    })
    .catch(() => {
      // Fallback for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = window.location.href;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);

      showToast("URL copied!", "success");
    });
}

function inviteBot(botType) {
  socket.emit("invite_bot", roomId, botType);
}

// Bot invite result handlers
socket.on("bot_invite_result", (message) => {
  if (!message.includes("already in room")) {
    showToast(message, "success");
  }
});

socket.on("bot_invite_error", (error) => {
  console.error("Bot invite error:", error);
  showToast(`Failed to invite bot: ${error}`, "error");
});

socket.on("end_game_error", (error) => {
  console.error("End game error:", error);
  showToast(`Cannot end game: ${error}`, "error");
});

function selectCapital() {
  if (!gameState || !Array.isArray(gameState.capitals)) return;
  const capitalPos = gameState.capitals[playerIndex];
  if (capitalPos >= 0) {
    setSelectedTile(capitalPos);
  }
}

// Track cycling state for space bar
let cycleIndex = 0;

function cycleOwnedTiles() {
  if (!gameState || playerIndex < 0) return;

  // Get all owned tiles (capital, cities, captured enemy capitals)
  const ownedTiles = [];

  // Add player's own capital
  const playerCapital = gameState.capitals[playerIndex];
  if (playerCapital >= 0) {
    ownedTiles.push(playerCapital);
  }

  // Add owned cities
  if (gameState.cities) {
    gameState.cities.forEach((cityPos) => {
      if (gameState.terrain[cityPos] === playerIndex) {
        ownedTiles.push(cityPos);
      }
    });
  }

  // Add captured enemy capitals
  if (gameState.capitals) {
    gameState.capitals.forEach((capitalPos, index) => {
      if (
        index !== playerIndex &&
        capitalPos >= 0 &&
        gameState.terrain[capitalPos] === playerIndex
      ) {
        ownedTiles.push(capitalPos);
      }
    });
  }

  if (ownedTiles.length === 0) return;

  // Cycle through owned tiles
  cycleIndex = cycleIndex % ownedTiles.length;
  if (selectedTile === ownedTiles[cycleIndex]) {
    cycleIndex = (cycleIndex + 1) % ownedTiles.length;
  }
  if (selectedTile !== ownedTiles[cycleIndex]) {
    soundManager.play("cycleTiles");
  }
  setSelectedTile(ownedTiles[cycleIndex]);
  cycleIndex = (cycleIndex + 1) % ownedTiles.length;
}

// Make canvas focusable
canvas.tabIndex = 0;

// Keyboard controls
document.addEventListener("keydown", (e) => {
  // Only handle keyboard events if the canvas is focused
  if (document.activeElement !== canvas) return;

  // Shift key cursor feedback
  if (e.key === "Shift" && !isDragging) {
    canvas.style.cursor = "grab";
  }

  // Spacebar: Cycle through owned tiles (capital, cities, captured capitals)
  if (e.key === " " || e.key === "Spacebar") {
    if (gameState && playerIndex >= 0) {
      cycleOwnedTiles();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
  }

  // Game controls (only if game is active)
  if (gameState && playerIndex >= 0 && selectedTile !== null) {
    let targetTile = null;
    const row = Math.floor(selectedTile / gameState.width);
    const col = selectedTile % gameState.width;

    switch (e.key) {
      case "ArrowUp":
      case "w":
      case "W":
        if (row > 0) targetTile = selectedTile - gameState.width;
        break;
      case "ArrowDown":
      case "s":
      case "S":
        if (row < gameState.height - 1)
          targetTile = selectedTile + gameState.width;
        break;
      case "ArrowLeft":
      case "a":
      case "A":
        if (col > 0) targetTile = selectedTile - 1;
        break;
      case "ArrowRight":
      case "d":
      case "D":
        if (col < gameState.width - 1) targetTile = selectedTile + 1;
        break;
    }

    if (targetTile !== null && visibleTiles.has(targetTile)) {
      attemptMove(selectedTile, targetTile);
      e.preventDefault();
      return;
    }
  }
});

// Chat functionality
const chatMessages = document.getElementById("chatMessages");
const chatInput = document.getElementById("chatInput");
const sendChatBtn = document.getElementById("sendChatBtn");

function sendChatMessage() {
  const message = chatInput.value.trim();
  if (message && roomId) {
    socket.emit("chat_message", {
      gameId: roomId,
      message: message,
      username: lastUsername || "Anonymous",
    });
    chatInput.value = "";
  }
}

sendChatBtn.addEventListener("click", sendChatMessage);

chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
});

socket.on("chat_message", (data) => {
  if (!data.isSystem && window.__fogBlocked && window.__fogBlocked.has(data.username)) return;
  const messageDiv = document.createElement("div");
  messageDiv.style.marginBottom = "3px";
  messageDiv.style.fontSize = "13px";
  const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const timeSpan = document.createElement("span");
  timeSpan.style.color = "#999"; timeSpan.style.fontSize = "11px";
  timeSpan.textContent = "[" + timestamp + "] ";
  messageDiv.appendChild(timeSpan);
  if (data.isSystem) {
    const span = document.createElement("span");
    span.style.color = "#ff6600"; span.style.fontWeight = "bold"; span.style.fontStyle = "italic";
    span.textContent = "\u26a1 " + data.message;
    messageDiv.appendChild(span);
    announce(data.message);
  } else {
    const nameSpan = document.createElement("span");
    nameSpan.style.color = data.playerIndex >= 0 ? playerColors[data.playerIndex] : "#666";
    nameSpan.style.fontWeight = "bold";
    nameSpan.textContent = data.username + ": ";
    const msgSpan = document.createElement("span");
    msgSpan.textContent = data.message;
    messageDiv.appendChild(nameSpan);
    messageDiv.appendChild(msgSpan);
  }
  const wasScrolledToBottom = chatMessages.scrollTop >= chatMessages.scrollHeight - chatMessages.clientHeight - 5;
  chatMessages.appendChild(messageDiv);
  if (wasScrolledToBottom) chatMessages.scrollTop = chatMessages.scrollHeight;
});

// Initialize animation on page load if no game is active
document.addEventListener("DOMContentLoaded", () => {
  // Start animation if no game is running
  if (!gameStarted && !gameState) {
    startAnimation();
  }
});

// Zoom control functions
function zoomIn() {
  if (!gameState) return;

  const calculatedMinZoom = calculateMinZoom();
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;

  const worldX = (centerX + camera.x) / camera.zoom;
  const worldY = (centerY + camera.y) / camera.zoom;

  const zoomFactor = 1.05; // Reduced from 1.1 for finer control
  const newZoom = Math.max(
    calculatedMinZoom,
    Math.min(camera.maxZoom, camera.zoom * zoomFactor)
  );

  if (newZoom !== camera.zoom) {
    camera.zoom = newZoom;
    camera.x = worldX * camera.zoom - centerX;
    camera.y = worldY * camera.zoom - centerY;
    camera.targetX = camera.x;
    camera.targetY = camera.y;

    drawGame();
  }
}

function zoomOut() {
  if (!gameState) return;

  const calculatedMinZoom = calculateMinZoom();
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;

  const worldX = (centerX + camera.x) / camera.zoom;
  const worldY = (centerY + camera.y) / camera.zoom;

  const zoomFactor = 0.95; // Reduced from 0.9 for finer control
  const newZoom = Math.max(
    calculatedMinZoom,
    Math.min(camera.maxZoom, camera.zoom * zoomFactor)
  );

  if (newZoom !== camera.zoom) {
    camera.zoom = newZoom;
    camera.x = worldX * camera.zoom - centerX;
    camera.y = worldY * camera.zoom - centerY;
    camera.targetX = camera.x;
    camera.targetY = camera.y;

    drawGame();
  }
}

function fitToScreen() {
  if (!gameState) return;

  // Calculate zoom to fit with 20px padding top and bottom
  const paddingTop = 20;
  const paddingBottom = 20;
  const availableHeight = canvas.height - paddingTop - paddingBottom;
  const availableWidth = canvas.width;

  const mapPixelWidth = gameState.width * 35;
  const mapPixelHeight = gameState.height * 35;

  // Calculate zoom that fits with padding
  const zoomX = availableWidth / mapPixelWidth;
  const zoomY = availableHeight / mapPixelHeight;

  // Use smaller zoom to ensure both dimensions fit
  camera.zoom = Math.min(zoomX, zoomY);

  // Calculate the zoomed map size
  const zoomedMapWidth = mapPixelWidth * camera.zoom;
  const zoomedMapHeight = mapPixelHeight * camera.zoom;

  // Center horizontally
  camera.x = -(canvas.width - zoomedMapWidth) / 2;

  // Center vertically with padding
  camera.y = -(availableHeight - zoomedMapHeight) / 2 - paddingTop;

  camera.targetX = camera.x;
  camera.targetY = camera.y;

  drawGame();
}

// Make zoom functions globally accessible
window.zoomIn = zoomIn;
window.zoomOut = zoomOut;
window.fitToScreen = fitToScreen;

// Long press functionality for zoom buttons
let zoomInterval = null;

function startLongPress(zoomFunction) {
  // Execute immediately on first press
  zoomFunction();

  // Then execute repeatedly while held
  zoomInterval = setInterval(zoomFunction, 200);
}

function stopLongPress() {
  if (zoomInterval) {
    clearInterval(zoomInterval);
    zoomInterval = null;
  }
}

// Add long press listeners to zoom buttons
document.addEventListener("DOMContentLoaded", () => {
  const zoomInBtn = document.getElementById("zoomInBtn");
  const zoomOutBtn = document.getElementById("zoomOutBtn");

  if (zoomInBtn) {
    // Mouse events
    zoomInBtn.addEventListener("mousedown", () => startLongPress(zoomIn));
    zoomInBtn.addEventListener("mouseup", stopLongPress);
    zoomInBtn.addEventListener("mouseleave", stopLongPress);

    // Touch events
    zoomInBtn.addEventListener("touchstart", (e) => {
      e.preventDefault();
      startLongPress(zoomIn);
    });
    zoomInBtn.addEventListener("touchend", stopLongPress);
    zoomInBtn.addEventListener("touchcancel", stopLongPress);
  }

  if (zoomOutBtn) {
    // Mouse events
    zoomOutBtn.addEventListener("mousedown", () => startLongPress(zoomOut));
    zoomOutBtn.addEventListener("mouseup", stopLongPress);
    zoomOutBtn.addEventListener("mouseleave", stopLongPress);

    // Touch events
    zoomOutBtn.addEventListener("touchstart", (e) => {
      e.preventDefault();
      startLongPress(zoomOut);
    });
    zoomOutBtn.addEventListener("touchend", stopLongPress);
    zoomOutBtn.addEventListener("touchcancel", stopLongPress);
  }
});

// Ripple effect functions
function createRipple(x, y, size = "normal") {
  const randomColor =
    playerColors[Math.floor(Math.random() * playerColors.length)];
  const maxRadius = size === "big" ? 400 : 200;
  const lineWidth = size === "big" ? 16 : 4;
  ripples.push({
    x: x,
    y: y,
    radius: 0,
    maxRadius: maxRadius,
    lineWidth: lineWidth,
    opacity: 1,
    startTime: animationTime,
    color: randomColor,
  });
}

function updateRipples() {
  ripples = ripples.filter((ripple) => {
    const age = animationTime - ripple.startTime;
    const progress = age / 1000; // 1 second duration

    if (progress >= 1) return false; // Remove old ripples

    ripple.radius = progress * ripple.maxRadius;
    ripple.opacity = 1 - progress;

    return true;
  });
}

// Canvas resizing functionality - Responsive viewport window - FIXED VERSION 123
function resizeCanvas() {
  const canvas = document.getElementById("gameBoard");
  const container = canvas.parentElement;

  if (!container) return;

  // Let the container size itself via flexbox first
  const containerRect = container.getBoundingClientRect();
  const containerWidth = containerRect.width - 6; // Account for border

  // Constrain height to viewport to prevent overflow scrolling
  const maxHeight = window.innerHeight - containerRect.top - 20; // 20px bottom margin
  const containerHeight = Math.min(containerRect.height, maxHeight) - 6; // Account for border

  // Only update if container has meaningful size
  if (containerWidth > 0 && containerHeight > 0) {
    // Canvas internal dimensions match display dimensions exactly (1:1 pixel mapping)
    canvas.width = containerWidth;
    canvas.height = containerHeight;
    canvas.style.width = containerWidth + "px";
    canvas.style.height = containerHeight + "px";

    // Camera follow disabled - manual panning only
    // Center on active tile when canvas size changes
    // if (gameStarted && selectedTile !== null) {
    //   updateCamera();
    // }
    drawGame();
  }
}

// Initialize canvas sizing
window.addEventListener("load", resizeCanvas);
window.addEventListener("resize", resizeCanvas);

// Mobile controls toggle function
function toggleMobileControls() {
  const gameControls = document.getElementById("gameControls");

  if (!gameControls) {
    console.error("gameControls element not found");
    return;
  }

  // Toggle mobile-open class
  if (gameControls.classList.contains("mobile-open")) {
    gameControls.classList.remove("mobile-open");
  } else {
    gameControls.classList.add("mobile-open");
  }

  // Resize canvas after animation completes
  setTimeout(() => {
    resizeCanvas();
  }, 300);
}

function closeMobileControls() {
  const gameControls = document.getElementById("gameControls");

  if (!gameControls) {
    console.error("gameControls element not found");
    return;
  }

  gameControls.classList.remove("mobile-open");

  // Resize canvas after animation completes
  setTimeout(() => {
    resizeCanvas();
  }, 300);
}

function switchSidebarTab(tabName) {
  // Update tab buttons
  document.querySelectorAll(".sidebar-tab").forEach((tab) => {
    tab.classList.remove("active");
  });
  document
    .querySelector(`[onclick="switchSidebarTab('${tabName}')"]`)
    .classList.add("active");

  // Update tab content
  document.querySelectorAll(".sidebar-tab-content").forEach((content) => {
    content.classList.remove("active");
  });
  document.getElementById(tabName + "Tab").classList.add("active");

  // Initialize options tab when first opened
  if (tabName === "options") {
    initializeOptionsTab();
    // Enable preview mode if host and game not started
    if (isHost && !gameStarted) {
      isPreviewMode = true;
      stopAnimation();
      updateOverlayVisibility();
      socket.emit("request_preview", roomId);
    }
  } else {
    // Disable preview mode when leaving options tab
    if (isPreviewMode) {
      isPreviewMode = false;
      startAnimation();
      updateOverlayVisibility();
    }
  }

  const joinControls = document.querySelector("#joinControls");
  const playersList = document.querySelector(".players-list");
  if (tabName !== "gameInfo") {
    joinControls.classList.add("hidden");
    playersList.classList.add("hidden");
  } else {
    joinControls.classList.remove("hidden");
    playersList.classList.remove("hidden");
  }
}

function toggleSoundOption() {
  const checkbox = document.getElementById("soundToggle");
  optionsManager.set("sound", checkbox.checked);
  updateGranularSoundControls();
}

function initializeOptionsTab() {
  const soundToggle = document.getElementById("soundToggle");
  soundToggle.checked = optionsManager.get("sound");

  // Initialize granular sound checkboxes
  const soundOptions = optionsManager.get("sounds");
  document.querySelectorAll("[data-sound]").forEach((checkbox) => {
    const soundName = checkbox.getAttribute("data-sound");
    checkbox.checked = soundOptions[soundName];
    checkbox.addEventListener("change", () => {
      const sounds = optionsManager.get("sounds");
      sounds[soundName] = checkbox.checked;
      optionsManager.set("sounds", sounds);

      // Play the sound when enabled (if master sound is on)
      if (checkbox.checked && optionsManager.get("sound")) {
        soundManager.play(soundName);
      }
    });
  });

  updateGranularSoundControls();
}

function updateGranularSoundControls() {
  const masterEnabled = optionsManager.get("sound");
  document.querySelectorAll("[data-sound]").forEach((checkbox) => {
    checkbox.disabled = !masterEnabled;
  });
  document.querySelectorAll(".btn-small").forEach((btn) => {
    btn.disabled = !masterEnabled;
  });
}

function selectAllSounds() {
  const sounds = optionsManager.get("sounds");
  Object.keys(sounds).forEach((key) => (sounds[key] = true));
  optionsManager.set("sounds", sounds);
  document.querySelectorAll("[data-sound]").forEach((checkbox) => {
    checkbox.checked = true;
  });
}

function deselectAllSounds() {
  const sounds = optionsManager.get("sounds");
  Object.keys(sounds).forEach((key) => (sounds[key] = false));
  optionsManager.set("sounds", sounds);
  document.querySelectorAll("[data-sound]").forEach((checkbox) => {
    checkbox.checked = false;
  });
}

// Make functions globally accessible
window.toggleMobileControls = toggleMobileControls;
window.closeMobileControls = closeMobileControls;
window.switchSidebarTab = switchSidebarTab;
window.toggleSoundOption = toggleSoundOption;
window.selectAllSounds = selectAllSounds;
window.deselectAllSounds = deselectAllSounds;

// Add mouse and touch event listeners for ripples
function addRippleListeners() {
  // Only add listeners when animation is active (no game running)
  if (gameStarted || gameState) return;

  // Mouse events (throttled)
  canvas.addEventListener("mousemove", (e) => {
    if (!animationId) return; // Only when animation is running

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Throttle ripples - only create one every 200ms
    const now = Date.now();
    if (!canvas.lastMouseRipple || now - canvas.lastMouseRipple > 200) {
      createRipple(x, y);
      canvas.lastMouseRipple = now;
    }
  });

  // Touch events (throttled)
  canvas.addEventListener("touchmove", (e) => {
    if (!animationId) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;

    const now = Date.now();
    if (!canvas.lastTouchRipple || now - canvas.lastTouchRipple > 200) {
      createRipple(x, y);
      canvas.lastTouchRipple = now;
    }
  });

  // Click/tap for big ripples (no throttling)
  canvas.addEventListener("click", (e) => {
    if (!animationId) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    createRipple(x, y, "big");
  });

  // Touchstart for big ripples (no throttling)
  canvas.addEventListener("touchstart", (e) => {
    if (!animationId) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;
    createRipple(x, y, "big");
  });
}

function updateOverlayVisibility() {
  const gameOverlay = document.getElementById("gameOverlay");
  if (gameOverlay) {
    gameOverlay.style.display = isPreviewMode || gameStarted ? "none" : "flex";
  }
}

// Game mode management
function changeGameMode() {
  const select = document.getElementById("gameModeSelect");
  const mode = select.value;
  socket.emit("set_game_mode", roomId, mode);
  updateGameModeDisplay(mode);
}

function changeBoardSize() {
  const select = document.getElementById("boardSizeSelect");
  console.log("📐 Client: Changing board size to:", select.value);
  socket.emit("set_game_options", roomId, { boardSize: select.value });
  if (isPreviewMode) {
    socket.emit("request_preview", roomId);
  }
}

function changeCityDensity() {
  const select = document.getElementById("cityDensitySelect");
  socket.emit("set_game_options", roomId, { cityDensity: select.value });
  if (isPreviewMode) {
    socket.emit("request_preview", roomId);
  }
}

function changeMountainDensity() {
  const select = document.getElementById("mountainDensitySelect");
  socket.emit("set_game_options", roomId, { mountainDensity: select.value });
  if (isPreviewMode) {
    socket.emit("request_preview", roomId);
  }
}

function changeTowerDensity() {
  const select = document.getElementById("towerDensitySelect");
  socket.emit("set_game_options", roomId, { towerDensity: select.value });
  if (isPreviewMode) {
    socket.emit("request_preview", roomId);
  }
}

let swampDensityDebounce = null;

function changeSwampDensity() {
  const select = document.getElementById("swampDensitySelect");
  const valueDisplay = document.getElementById("swampDensityValue");
  if (valueDisplay) valueDisplay.textContent = select.value;
  
  // Clear existing timeout
  if (swampDensityDebounce) {
    clearTimeout(swampDensityDebounce);
  }
  
  // Debounce the actual update by 500ms
  swampDensityDebounce = setTimeout(() => {
    socket.emit("set_game_options", roomId, { swampDensity: parseInt(select.value) });
    if (isPreviewMode) {
      socket.emit("request_preview", roomId);
    }
  }, 500);
}

function updateGameModeDisplay(mode) {
  const display = document.getElementById("gameModeDisplay");
  console.log("Updating game mode display:", mode, "Element found:", !!display);
  if (display) {
    display.textContent = mode === "conquest" ? "Conquest" : "Elimination";
  }
}

socket.on("game_mode_changed", (mode) => {
  const select = document.getElementById("gameModeSelect");
  if (select) {
    select.value = mode;
  }
  updateGameModeDisplay(mode);
});

socket.on("game_options_changed", (options) => {
  const boardSizeSelect = document.getElementById("boardSizeSelect");
  const cityDensitySelect = document.getElementById("cityDensitySelect");
  const mountainDensitySelect = document.getElementById(
    "mountainDensitySelect"
  );
  const towerDensitySelect = document.getElementById("towerDensitySelect");
  const swampDensitySelect = document.getElementById("swampDensitySelect");
  const swampDensityValue = document.getElementById("swampDensityValue");

  if (boardSizeSelect) boardSizeSelect.value = options.boardSize;
  if (cityDensitySelect) cityDensitySelect.value = options.cityDensity;
  if (mountainDensitySelect)
    mountainDensitySelect.value = options.mountainDensity;
  if (towerDensitySelect) towerDensitySelect.value = options.towerDensity;
  if (swampDensitySelect) swampDensitySelect.value = options.swampDensity;
  if (swampDensityValue) swampDensityValue.textContent = options.swampDensity;
});

socket.on("preview_state", (data) => {
  console.log("📥 Client: Received preview_state", {
    isPreviewMode,
    hasMapData: !!data.mapData,
    mapDataLength: data.mapData?.length
  });
  if (isPreviewMode && data.mapData) {
    gameState = parseMapData(data.mapData);
    console.log("📐 Client: Parsed game state", {
      width: gameState.width,
      height: gameState.height,
      totalTiles: gameState.terrain.length,
      cities: gameState.cities?.length || 0,
      towers: gameState.lookoutTowers?.length || 0,
      strongholds: gameState.strongholds?.length || 0
    });
    
    // Strongholds are always visible - add to discovered tiles
    if (gameState.strongholds) {
      gameState.strongholds.forEach((stronghold) => {
        stronghold.tiles.forEach((tile) => {
          discoveredTiles.add(tile);
        });
      });
    }
    
    // Debug: Check terrain values for cities and towers
    if (gameState.cities && gameState.cities.length > 0) {
      console.log("🏙️ First city at position", gameState.cities[0], "terrain value:", gameState.terrain[gameState.cities[0]]);
    }
    if (gameState.lookoutTowers && gameState.lookoutTowers.length > 0) {
      console.log("🗼 First tower at position", gameState.lookoutTowers[0], "terrain value:", gameState.terrain[gameState.lookoutTowers[0]]);
    }
    
    // Mark all tiles as visible for preview
    visibleTiles.clear();
    for (let i = 0; i < gameState.terrain.length; i++) {
      visibleTiles.add(i);
    }
    initializeCamera();
    updateOverlayVisibility();
    drawGame();
  }
});

// ---------------------------------------------------------- Accessibility ---
// aria-live announcements, text summary of visible state, keyboard cursor,
// colorblind-safe palette, tutorial checklist. All optional and dismissible.
let kbCursor = null;
const colorblindPalette = ["#0072B2","#E69F00","#009E73","#CC79A7","#56B4E9","#D55E00","#F0E442","#000000"];
const defaultPalette = playerColors.slice();
if (localStorage.getItem("fogColorblind") === "1") {
  colorblindPalette.forEach((c, i) => (playerColors[i] = c));
}
if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.documentElement.classList.add("reduced-motion");
}

function announce(message) {
  const live = document.getElementById("ariaLive");
  if (live) live.textContent = message;
}

function visibleSummary() {
  if (!gameState) return "No game loaded yet.";
  const mine = playerIndex >= 0
    ? gameState.terrain.filter((t) => t === playerIndex).length : 0;
  const myArmies = playerIndex >= 0
    ? gameState.armies.reduce((sum, a, i) => gameState.terrain[i] === playerIndex ? sum + a : sum, 0) : 0;
  const seenCities = (gameState.cities || []).length;
  const seenTowers = (gameState.lookoutTowers || []).length;
  const knownCapitals = (gameState.capitals || []).filter((c) => c >= 0).length;
  const cursorText = kbCursor !== null && gameState.width
    ? " Cursor at row " + (Math.floor(kbCursor / gameState.width) + 1) +
      ", column " + ((kbCursor % gameState.width) + 1) +
      ", terrain " + describeTile(kbCursor) + "."
    : "";
  return "Turn " + (gameState.turn || 0) + ". You hold " + mine +
    " visible tiles with " + myArmies + " armies. Visible cities: " + seenCities +
    ". Visible towers: " + seenTowers + ". Known capitals: " + knownCapitals + "." + cursorText;
}

function describeTile(i) {
  if (!gameState) return "unknown";
  const t = gameState.terrain[i];
  if (t === -3) return "fog";
  if (t === -2) return "mountain";
  if (t === -6) return "city with " + gameState.armies[i] + " defense";
  if (t === -5) return "lookout tower";
  if (t === -7) return "stronghold";
  if (t === -8) return "swamp";
  if (t === -1) return "empty land";
  if (t === playerIndex) return "your tile with " + gameState.armies[i] + " armies";
  const owner = (players || [])[t];
  return (owner ? owner.username : "enemy") + " tile with " + gameState.armies[i] + " armies";
}

document.addEventListener("keydown", (e) => {
  if (!gameState || playerIndex < 0) return;
  const tag = (document.activeElement || {}).tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.key === "i" || e.key === "I") {
    announce(visibleSummary());
    const summaryEl = document.getElementById("visibleSummary");
    if (summaryEl) summaryEl.textContent = visibleSummary();
    return;
  }
  if (!e.altKey) return;
  if (kbCursor === null) {
    kbCursor = gameState.capitals && gameState.capitals[playerIndex] >= 0
      ? gameState.capitals[playerIndex] : selectedTile || 0;
  }
  const w = gameState.width;
  let next = kbCursor;
  if (e.key === "ArrowUp") next = Math.max(0, kbCursor - w);
  else if (e.key === "ArrowDown") next = Math.min(gameState.terrain.length - 1, kbCursor + w);
  else if (e.key === "ArrowLeft") next = Math.max(0, kbCursor - 1);
  else if (e.key === "ArrowRight") next = Math.min(gameState.terrain.length - 1, kbCursor + 1);
  else if (e.key === "Enter") {
    if (gameState.terrain[kbCursor] === playerIndex) {
      selectedTile = kbCursor;
      announce("Selected " + describeTile(kbCursor));
    } else if (selectedTile !== null && isAdjacent(selectedTile, kbCursor)) {
      attemptMove(selectedTile, kbCursor);
      announce("Attacking " + describeTile(kbCursor));
    } else {
      announce(describeTile(kbCursor) + ". Select one of your tiles first, then Alt+Enter an adjacent tile to attack.");
    }
    e.preventDefault();
    return;
  } else return;
  kbCursor = next;
  announce("Row " + (Math.floor(kbCursor / w) + 1) + ", column " + ((kbCursor % w) + 1) + ": " + describeTile(kbCursor));
  e.preventDefault();
});

// Tutorial checklist: guidance only, never blocks play.
const tutorialMode = new URLSearchParams(location.search).get("tutorial") === "1";
const tutorialSteps = [
  { id: "expand", text: "Expand: select your capital and move into an empty tile.", done: () => gameState && playerIndex >= 0 && gameState.terrain.filter((t) => t === playerIndex).length > 1 },
  { id: "city", text: "Capture a city or lookout tower for income and vision.", done: () => gameState && playerIndex >= 0 && ((gameState.cities || []).some((c) => gameState.terrain[c] === playerIndex) || (gameState.lookoutTowers || []).some((t) => gameState.terrain[t] === playerIndex)) },
  { id: "capital", text: "Find the enemy capital. Capturing it eliminates that player.", done: () => gameState && (gameState.capitals || []).some((c, i) => c >= 0 && i !== playerIndex) },
];
let tutorialAnnounced = false;
setInterval(() => {
  const box = document.getElementById("tutorialChecklist");
  if (!box || !tutorialMode) return;
  box.style.display = "block";
  const list = box.querySelector("ul");
  if (!list) return;
  list.textContent = "";
  let allDone = true;
  for (const step of tutorialSteps) {
    const done = !!step.done();
    if (!done) allDone = false;
    const li = document.createElement("li");
    li.textContent = (done ? "Done: " : "Todo: ") + step.text;
    list.appendChild(li);
  }
  if (allDone && !tutorialAnnounced) {
    tutorialAnnounced = true;
    announce("Tutorial complete. Finish the match or head back for a quick match.");
    if (window.FogAnalytics) FogAnalytics.track("tutorial_complete", {});
  }
}, 1000);

// Quick match / tutorial deep links auto-join with the saved name.
window.addEventListener("load", () => {
  const params = new URLSearchParams(location.search);
  if (params.get("quick") === "1" || params.get("tutorial") === "1") {
    const saved = localStorage.getItem("username");
    const input = document.getElementById("usernameInput");
    if (input && saved) input.value = saved;
    if (input && !input.value) input.value = "Player " + Math.floor(Math.random() * 900 + 100);
    setTimeout(() => { if (playerIndex < 0) joinAsPlayer(); }, 400);
  }
  if (params.get("invite") === "1" && window.FogAnalytics) {
    FogAnalytics.track("invite_accepted", {});
  }
});
