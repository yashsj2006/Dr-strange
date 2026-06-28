import './style.css';
import { HandLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

// Element references
const video = document.getElementById("webcam");
const canvasElement = document.getElementById("output_canvas");
const canvasCtx = canvasElement.getContext("2d");
const enableWebcamButton = document.getElementById("enableWebcamButton");
const effectSelect = document.getElementById("effect-select");
const loadingOverlay = document.getElementById("loading");
const uiPanel = document.querySelector(".ui-panel");
let handLandmarker = undefined;
let webcamRunning = false;
let lastVideoTime = -1;
let rotationDegree = 0;

// Magic Styles (Hue rotation degrees)
const magicStyles = {
  classic: { filter: "none", inner: "orange.png", outer: "orange.png" },
  time: { filter: "hue-rotate(90deg) saturate(1.5)", inner: "light_orange.png", outer: "orange.png" }, // Green
  chaos: { filter: "hue-rotate(-40deg) saturate(1.2)", inner: "light_orange.png", outer: "red.png" }, // Red
  space: { filter: "hue-rotate(180deg) saturate(1.5)", inner: "blue.png", outer: "orange.png" } // Blue
};

// Image Caches
const innerImages = {};
const outerImages = {};

// Load images asynchronously
async function loadImages() {
  const innerSources = ["blue.png", "light_orange.png", "orange.png"];
  const outerSources = ["dark_red.png", "orange.png", "red.png"];

  const loadImage = (src, folder) => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `/assets/${folder}/${src}`;
    });
  };

  for (const src of innerSources) {
    innerImages[src] = await loadImage(src, "inner_circles");
  }
  for (const src of outerSources) {
    outerImages[src] = await loadImage(src, "outer_circles");
  }
}

// Initialize MediaPipe
async function createHandLandmarker() {
  try {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm"
    );
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numHands: 2
    });
  } catch (e) {
    console.error("Failed to load MediaPipe model", e);
  }
}

// Helper: distance between two landmarks
function calcDistance(p1, p2, w, h) {
  const dx = (p1.x - p2.x) * w;
  const dy = (p1.y - p2.y) * h;
  return Math.sqrt(dx * dx + dy * dy);
}

// Draw rotating shield on canvas
function drawShield(x, y, radius, innerImg, outerImg, filterCSS) {
  canvasCtx.save();
  // Apply visual style via CSS filter
  canvasCtx.filter = filterCSS;
  
  canvasCtx.translate(x, y);
  
  // Draw Outer Circle
  canvasCtx.save();
  canvasCtx.rotate((rotationDegree * Math.PI) / 180);
  canvasCtx.drawImage(outerImg, -radius, -radius, radius * 2, radius * 2);
  canvasCtx.restore();

  // Draw Inner Circle (rotates opposite direction)
  canvasCtx.save();
  canvasCtx.rotate((-rotationDegree * Math.PI) / 180);
  canvasCtx.drawImage(innerImg, -radius, -radius, radius * 2, radius * 2);
  canvasCtx.restore();

  canvasCtx.restore();
}

async function renderLoop() {
  if (!webcamRunning) return;

  canvasElement.width = video.videoWidth;
  canvasElement.height = video.videoHeight;
  
  const w = canvasElement.width;
  const h = canvasElement.height;

  let startTimeMs = performance.now();
  if (lastVideoTime !== video.currentTime) {
    lastVideoTime = video.currentTime;
    const results = handLandmarker.detectForVideo(video, startTimeMs);

    canvasCtx.clearRect(0, 0, w, h);

    if (results.landmarks) {
      for (const landmarks of results.landmarks) {
        // Points based on Python logic:
        // 0: wrist, 5: index_mcp, 8: index_tip, 9: middle_mcp, 20: pinky_tip
        const wrist = landmarks[0];
        const index_mcp = landmarks[5];
        const index_tip = landmarks[8];
        const middle_mcp = landmarks[9];
        const pinky_tip = landmarks[20];

        const indexWristDist = calcDistance(wrist, index_mcp, w, h);
        const indexPinkyDist = calcDistance(index_tip, pinky_tip, w, h);
        const ratio = indexPinkyDist / indexWristDist;

        // If hand is open
        if (ratio >= 1.3) {
          const centerX = middle_mcp.x * w;
          const centerY = middle_mcp.y * h;
          
          // Shield size is relative to hand size (wrist to index_mcp)
          const shieldRadius = indexWristDist * 2.5;
          
          // Get current style
          const currentStyle = magicStyles[effectSelect.value];
          const innerImg = innerImages[currentStyle.inner];
          const outerImg = outerImages[currentStyle.outer];

          if (innerImg && outerImg) {
             drawShield(centerX, centerY, shieldRadius, innerImg, outerImg, currentStyle.filter);
          }
        }
      }
    }
  }

  // Update rotation state
  rotationDegree = (rotationDegree + 4) % 360;

  // Call this function again to keep predicting when the browser is ready.
  requestAnimationFrame(renderLoop);
}

// Enable Webcam
async function enableCam() {
  if (!handLandmarker) {
    console.log("Wait! objectDetector not loaded yet.");
    return;
  }
  
  webcamRunning = true;
  enableWebcamButton.classList.add("hidden");
  uiPanel.classList.add("webcam-active");

  const constraints = {
    video: { width: 1280, height: 720, facingMode: "user" }
  };

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = stream;
    video.addEventListener("loadeddata", renderLoop);
  } catch (err) {
    console.error("Webcam error:", err);
  }
}

// App Initialization
async function init() {
  loadingOverlay.classList.add("active");
  
  // Load models and images in parallel
  await Promise.all([
    createHandLandmarker(),
    loadImages()
  ]);
  
  loadingOverlay.classList.remove("active");
  
  // Setup event listeners
  enableWebcamButton.addEventListener("click", enableCam);
}

init();
