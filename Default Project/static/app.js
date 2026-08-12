const video = document.querySelector("#video");
const overlay = document.querySelector("#overlay");
const captureCanvas = document.querySelector("#captureCanvas");
const cameraButton = document.querySelector("#cameraButton");
const pauseButton = document.querySelector("#pauseButton");
const cameraEmpty = document.querySelector("#cameraEmpty");
const cameraStatus = document.querySelector("#cameraStatus");
const detectionText = document.querySelector("#detectionText");
const fpsText = document.querySelector("#fpsText");
const arabicText = document.querySelector("#arabicText");
const signGlyph = document.querySelector("#signGlyph");
const signName = document.querySelector("#signName");
const confidenceValue = document.querySelector("#confidenceValue");
const confidenceBar = document.querySelector("#confidenceBar");

const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],
  [10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],
  [17,18],[18,19],[19,20]
];

let stream = null;
let running = false;
let requestInFlight = false;
let translated = "";
let candidate = null;
let candidateSince = 0;
let lastCommitted = null;
let lastCommitTime = 0;
let frameCount = 0;
let fpsStarted = performance.now();
let signSequence = [];
let signIndex = -1;
let signTimer = null;
let avatarPlaying = false;

const SIGN_TOKENS = {
  "ا": "aleff", "أ": "aleff", "إ": "aleff", "آ": "aleff", "ء": "aleff",
  "ب": "bb", "ت": "taa", "ث": "thaa", "ج": "jeem", "ح": "haa", "خ": "khaa",
  "د": "dal", "ذ": "thal", "ر": "ra", "ز": "zay", "س": "seen", "ش": "sheen",
  "ص": "saad", "ض": "dhad", "ط": "ta", "ظ": "dha", "ع": "ain", "غ": "ghain",
  "ف": "fa", "ق": "gaaf", "ك": "kaaf", "ل": "laam", "م": "meem", "ن": "nun",
  "ه": "ha", "ة": "toot", "و": "waw", "ي": "yaa", "ى": "ya", " ": "space",
  "0": "0", "1": "1", "2": "2", "3": "3", "4": "4", "5": "5", "6": "6",
  "7": "7", "8": "8", "9": "9", "10": "10", "٠": "0", "١": "1", "٢": "2",
  "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "١٠": "10",
};

const SUPPORTED_SIGNS = ["ا","ب","ت","ث","ج","ح","خ","د","ذ","ر","ز","س","ش","ص","ض","ط","ظ","ع","غ","ف","ق","ك","ل","م","ن","ه","ة","و","ي","ى","0","1","2","3","4","5","6","7","8","9","10"];

const ARABIC_SIGN_NAMES = {
  aleff:"ألف", bb:"باء", taa:"تاء", thaa:"ثاء", jeem:"جيم", haa:"حاء", khaa:"خاء",
  dal:"دال", thal:"ذال", ra:"راء", zay:"زاي", seen:"سين", sheen:"شين", saad:"صاد",
  dhad:"ضاد", ta:"طاء", dha:"ظاء", ain:"عين", ghain:"غين", fa:"فاء", gaaf:"قاف",
  kaaf:"كاف", laam:"لام", meem:"ميم", nun:"نون", ha:"هاء", toot:"تاء مربوطة",
  waw:"واو", yaa:"ياء", ya:"ألف مقصورة", space:"مسافة"
};

const HAND_POSES = {
  aleff:[18,0,4,8,12,-72,-8], bb:[65,15,70,72,75,-78,-20], taa:[75,0,0,72,78,-64,5],
  thaa:[72,0,0,0,78,-58,8], jeem:[15,75,72,68,62,-50,-24], haa:[5,58,72,76,72,-46,-10],
  khaa:[45,0,68,74,76,-42,18], dal:[70,0,10,74,78,-76,4], thal:[70,0,0,70,78,-70,12],
  ra:[62,8,15,70,76,-62,-12], zay:[68,0,62,72,78,-66,0], seen:[20,0,0,0,75,-55,-8],
  sheen:[40,0,0,0,62,-50,14], saad:[10,58,64,70,76,-38,-18], dhad:[30,0,72,74,76,-44,20],
  ta:[62,0,8,70,78,-72,16], dha:[50,0,0,65,76,-60,22], ain:[25,55,62,68,72,-36,-28],
  ghain:[20,35,65,70,72,-34,28], fa:[0,20,70,75,78,-48,-18], gaaf:[0,0,55,70,76,-52,20],
  kaaf:[35,0,0,0,65,-64,-2], laam:[0,0,70,75,78,-80,-18], meem:[76,72,72,72,72,-35,10],
  nun:[55,0,72,76,78,-74,-6], ha:[25,38,65,70,72,-45,30], toot:[70,0,0,75,78,-60,-20],
  waw:[60,65,70,72,75,-30,34], yaa:[15,65,70,0,0,-58,-28], ya:[35,70,72,65,0,-48,32],
  space:[0,0,0,0,0,-18,0], "0":[76,72,72,72,72,-45,0], "1":[70,0,76,78,80,-72,0],
  "2":[70,0,0,78,80,-65,0], "3":[65,0,0,0,80,-58,0], "4":[55,0,0,0,0,-50,0],
  "5":[0,0,0,0,0,-42,0], "6":[0,0,0,0,70,-40,10], "7":[0,0,0,70,75,-42,-10],
  "8":[0,0,70,75,78,-48,12], "9":[0,70,74,76,78,-55,-12], "10":[0,0,68,72,75,-70,18]
};


function setTranslated(value) {
  translated = value;
  arabicText.textContent = value || "ابدأ بالإشارة";
  arabicText.dataset.empty = value ? "false" : "true";
}

function drawLandmarks(points) {
  const rect = overlay.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  overlay.width = rect.width * scale;
  overlay.height = rect.height * scale;
  const context = overlay.getContext("2d");
  context.scale(scale, scale);
  context.strokeStyle = "#f3c84b";
  context.fillStyle = "#ffffff";
  context.lineWidth = 2;
  for (const [start, end] of HAND_CONNECTIONS) {
    context.beginPath();
    context.moveTo(points[start].x * rect.width, points[start].y * rect.height);
    context.lineTo(points[end].x * rect.width, points[end].y * rect.height);
    context.stroke();
  }
  for (const point of points) {
    context.beginPath();
    context.arc(point.x * rect.width, point.y * rect.height, 3.8, 0, Math.PI * 2);
    context.fill();
  }
}

function clearOverlay() {
  overlay.getContext("2d").clearRect(0, 0, overlay.width, overlay.height);
}

function updatePrediction(prediction) {
  const confidence = prediction.confidence;
  signGlyph.textContent = prediction.arabic === " " ? "␠" : prediction.arabic;
  signName.textContent = ARABIC_SIGN_NAMES[prediction.label] || prediction.label;
  confidenceValue.textContent = `${Math.round(confidence * 100)}%`;
  confidenceBar.style.width = `${confidence * 100}%`;
  detectionText.textContent = confidence >= 0.65 ? "تم تثبيت الإشارة" : "ثبّت يدك قليلاً";

  const now = performance.now();
  if (confidence < 0.72) {
    candidate = null;
    return;
  }
  if (candidate !== prediction.label) {
    candidate = prediction.label;
    candidateSince = now;
    return;
  }
  const released = lastCommitted !== candidate || now - lastCommitTime > 2200;
  if (now - candidateSince > 650 && released) {
    setTranslated(translated + prediction.arabic);
    lastCommitted = candidate;
    lastCommitTime = now;
    candidateSince = now;
  }
}

async function analyzeFrame() {
  if (!running || requestInFlight || video.readyState < 2) return;
  requestInFlight = true;
  captureCanvas.width = 480;
  captureCanvas.height = Math.round(480 * video.videoHeight / video.videoWidth);
  captureCanvas.getContext("2d").drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
  const blob = await new Promise(resolve => captureCanvas.toBlob(resolve, "image/jpeg", 0.78));
  try {
    const response = await fetch("/api/predict", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Prediction failed");
    if (result.hand_detected) {
      drawLandmarks(result.landmarks);
      updatePrediction(result.prediction);
    } else {
      clearOverlay();
      detectionText.textContent = "لم يتم اكتشاف يد";
      candidate = null;
      signGlyph.textContent = "--";
      signName.textContent = "لم يتم اكتشاف إشارة";
      confidenceValue.textContent = "0%";
      confidenceBar.style.width = "0";
    }
    frameCount += 1;
    const elapsed = performance.now() - fpsStarted;
    if (elapsed > 1000) {
      fpsText.textContent = `${Math.round(frameCount * 1000 / elapsed)} إطار/ث`;
      frameCount = 0;
      fpsStarted = performance.now();
    }
  } catch (error) {
    detectionText.textContent = error.message;
  } finally {
    requestInFlight = false;
  }
}

function scheduleAnalysis() {
  if (!stream) return;
  analyzeFrame();
  window.setTimeout(scheduleAnalysis, 110);
}

async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream;
    running = true;
    cameraEmpty.classList.add("hidden");
    cameraStatus.textContent = "مباشر";
    cameraStatus.classList.add("live");
    cameraButton.disabled = true;
    pauseButton.disabled = false;
    pauseButton.textContent = "إيقاف مؤقت";
    detectionText.textContent = "جارٍ البحث عن اليد";
    scheduleAnalysis();
  } catch (error) {
    detectionText.textContent = "تم رفض إذن الكاميرا";
    cameraEmpty.querySelector("strong").textContent = "يجب السماح باستخدام الكاميرا";
  }
}

cameraButton.addEventListener("click", startCamera);
pauseButton.addEventListener("click", () => {
  running = !running;
  pauseButton.textContent = running ? "إيقاف مؤقت" : "متابعة";
  cameraStatus.textContent = running ? "مباشر" : "متوقف";
  cameraStatus.classList.toggle("live", running);
  detectionText.textContent = running ? "جارٍ البحث عن اليد" : "التعرف متوقف مؤقتاً";
});
document.querySelector("#clearButton").addEventListener("click", () => setTranslated(""));
document.querySelector("#spaceButton").addEventListener("click", () => setTranslated(translated + " "));
document.querySelector("#deleteButton").addEventListener("click", () => setTranslated(Array.from(translated).slice(0, -1).join("")));
window.addEventListener("beforeunload", () => stream?.getTracks().forEach(track => track.stop()));

const phraseInput = document.querySelector("#phraseInput");
const phraseCount = document.querySelector("#phraseCount");
const sequenceStrip = document.querySelector("#sequenceStrip");
const avatar = document.querySelector("#avatar");
const avatarLetter = document.querySelector("#avatarLetter");
const avatarCaption = document.querySelector("#avatarCaption");
const avatarStatus = document.querySelector("#avatarStatus");
const avatarPlayButton = document.querySelector("#avatarPlayButton");
const sequenceProgress = document.querySelector("#sequenceProgress");

function updatePhraseCount() {
  phraseCount.textContent = `${Array.from(phraseInput.value).length} / 80`;
}

function tokenizeSigns(value) {
  const characters = Array.from(value);
  const tokens = [];
  for (let index = 0; index < characters.length;) {
    const pair = characters[index] + (characters[index + 1] || "");
    if (SIGN_TOKENS[pair]) {
      tokens.push({ display: pair, pose: SIGN_TOKENS[pair] });
      index += 2;
    } else if (SIGN_TOKENS[characters[index]]) {
      tokens.push({ display: characters[index], pose: SIGN_TOKENS[characters[index]] });
      index += 1;
    } else {
      index += 1;
    }
  }
  return tokens;
}

function applyHandShape(poseName) {
  const pose = HAND_POSES[poseName] || HAND_POSES.space;
  avatar.style.setProperty("--thumb-curl", `${pose[0]}deg`);
  avatar.style.setProperty("--index-curl", `${pose[1]}deg`);
  avatar.style.setProperty("--middle-curl", `${pose[2]}deg`);
  avatar.style.setProperty("--ring-curl", `${pose[3]}deg`);
  avatar.style.setProperty("--pinky-curl", `${pose[4]}deg`);
  avatar.style.setProperty("--arm-angle", `${pose[5]}deg`);
  avatar.style.setProperty("--wrist-angle", `${pose[6]}deg`);
}

function renderSequence() {
  window.clearTimeout(signTimer);
  avatarPlaying = false;
  avatarPlayButton.textContent = "تشغيل التسلسل";
  sequenceStrip.replaceChildren();
  signSequence = tokenizeSigns(phraseInput.value);
  signSequence.forEach((token, index) => {
    const item = document.createElement("span");
    item.className = "sequence-item";
    item.dataset.index = index;
    item.textContent = token.pose === "space" ? "·" : token.display;
    sequenceStrip.append(item);
  });
  signIndex = -1;
  avatarPlayButton.disabled = signSequence.length === 0;
  sequenceProgress.textContent = `0 / ${signSequence.length}`;
  avatarCaption.textContent = signSequence.length ? "جاهز لعرض الإشارات" : "اكتب حروفاً أو أرقاماً للبدء";
  avatarStatus.textContent = signSequence.length ? "جاهز" : "في الانتظار";
  avatar.className = "avatar";
  applyHandShape("space");
  avatarLetter.textContent = "—";
}

function showSign(index) {
  if (!signSequence.length) return;
  signIndex = index % signSequence.length;
  const token = signSequence[signIndex];
  document.querySelectorAll(".sequence-item").forEach(item => item.classList.toggle("active", Number(item.dataset.index) === signIndex));
  avatar.className = `avatar pose-${token.pose}`;
  applyHandShape(token.pose);
  avatarLetter.textContent = token.pose === "space" ? "␠" : token.display;
  avatarCaption.textContent = token.pose === "space" ? "مسافة" : `إشارة ${token.display}`;
  avatarStatus.textContent = "جارٍ العرض";
  sequenceProgress.textContent = `${signIndex + 1} / ${signSequence.length}`;
}

function playNextSign() {
  if (!avatarPlaying || !signSequence.length) return;
  showSign(signIndex + 1);
  signTimer = window.setTimeout(playNextSign, Number(document.querySelector("#avatarSpeed").value));
}

function toggleAvatar() {
  if (!signSequence.length) return;
  avatarPlaying = !avatarPlaying;
  avatarPlayButton.textContent = avatarPlaying ? "إيقاف مؤقت" : "تشغيل التسلسل";
  if (avatarPlaying) playNextSign(); else window.clearTimeout(signTimer);
  avatarStatus.textContent = avatarPlaying ? "جارٍ العرض" : "متوقف مؤقتاً";
}

phraseInput.addEventListener("input", () => { updatePhraseCount(); renderSequence(); });
document.querySelector("#signButton").addEventListener("click", () => {
  renderSequence();
  if (signSequence.length) { avatarPlaying = true; avatarPlayButton.textContent = "إيقاف مؤقت"; playNextSign(); }
});
avatarPlayButton.addEventListener("click", toggleAvatar);
document.querySelector("#reverseClearButton").addEventListener("click", () => {
  phraseInput.value = ""; updatePhraseCount(); renderSequence(); window.clearTimeout(signTimer); avatarPlaying = false; avatarPlayButton.textContent = "تشغيل التسلسل";
});

const supportedSigns = document.querySelector("#supportedSigns");
SUPPORTED_SIGNS.forEach(sign => {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = sign;
  button.addEventListener("click", () => {
    phraseInput.value += sign;
    updatePhraseCount();
    renderSequence();
    phraseInput.focus();
  });
  supportedSigns.append(button);
});
