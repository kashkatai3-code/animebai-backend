
// const express = require("express");
// const fs = require("fs");
// const path = require("path");

// const app = express();
// const PORT = process.env.PORT || 4000;
// const DB_FILE = path.join(__dirname, "anime-db.json");
// const AUTH_STATE_FILE = path.join(__dirname, "auth-state.json");
// const FEEDBACK_DB_FILE = path.join(__dirname, "feedback-db.json");
// const UPLOADS_DIR = path.join(__dirname, "uploads");
// const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "k_r_m_n_09";
// const SECRET_LOGIN = process.env.SECRET_LOGIN || "ванпис";
// const SECRET_PASSWORD = process.env.SECRET_PASSWORD || "kashkatai";
// const LOCK_DURATION_MS = 24 * 60 * 60 * 1000;
// const FALLBACK_IMAGE = "/klinokk.jpeg";

// app.set("trust proxy", 1);

// if (!fs.existsSync(UPLOADS_DIR)) {
//   fs.mkdirSync(UPLOADS_DIR, { recursive: true });
// }

// app.use((req, res, next) => {
//   res.header("Access-Control-Allow-Origin", "*");
//   res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
//   res.header(
//     "Access-Control-Allow-Headers",
//     "Content-Type, Authorization, x-admin-password, x-secret-login, x-secret-password, x-file-name, x-episode-number"
//   );
//   res.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
//   res.header("Pragma", "no-cache");
//   res.header("Expires", "0");
//   if (req.method === "OPTIONS") {
//     return res.sendStatus(204);
//   }
//   next();
// });

// app.use("/uploads", express.static(UPLOADS_DIR));
// app.use(express.json({ limit: "10mb" }));

// function getPublicBaseUrl(req) {
//   const envBase = (process.env.PUBLIC_BACKEND_URL || "").trim().replace(/\/+$/, "");
//   if (envBase) return envBase;
//   const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
//     .split(",")[0]
//     .trim();
//   const protocol = forwardedProto || req.protocol || "http";
//   return `${protocol}://${req.get("host")}`;
// }

// function writeJsonAtomic(filePath, data) {
//   const tmpFile = `${filePath}.tmp`;
//   fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), "utf8");
//   fs.renameSync(tmpFile, filePath);
// }

// const DEFAULT_AUTH_STATE = { failedAttempts: 0, lockUntil: 0 };

// function resetAuthStateOnStartup() {
//   writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
// }

// function readAuthState() {
//   if (!fs.existsSync(AUTH_STATE_FILE)) {
//     writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
//     return { ...DEFAULT_AUTH_STATE };
//   }
//   try {
//     const raw = fs.readFileSync(AUTH_STATE_FILE, "utf8");
//     const parsed = JSON.parse(raw);
//     return {
//       failedAttempts: Number(parsed?.failedAttempts) || 0,
//       lockUntil: Number(parsed?.lockUntil) || 0,
//     };
//   } catch {
//     writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
//     return { ...DEFAULT_AUTH_STATE };
//   }
// }

// function writeAuthState(state) {
//   writeJsonAtomic(AUTH_STATE_FILE, {
//     failedAttempts: Number(state.failedAttempts) || 0,
//     lockUntil: Number(state.lockUntil) || 0,
//   });
// }

// function formatAuthPayload(state, now = Date.now()) {
//   const isLocked = Number(state.lockUntil) > now;
//   const remainingMs = isLocked ? Math.max(0, Number(state.lockUntil) - now) : 0;
//   return {
//     isLocked,
//     lockUntil: isLocked ? Number(state.lockUntil) : 0,
//     remainingMs,
//     failedAttempts: Number(state.failedAttempts) || 0,
//   };
// }

// function readFeedbackDb() {
//   if (!fs.existsSync(FEEDBACK_DB_FILE)) {
//     const initial = { messages: [] };
//     writeJsonAtomic(FEEDBACK_DB_FILE, initial);
//     return initial;
//   }
//   try {
//     const raw = fs.readFileSync(FEEDBACK_DB_FILE, "utf8");
//     const parsed = JSON.parse(raw);
//     if (!parsed || !Array.isArray(parsed.messages)) {
//       return { messages: [] };
//     }
//     return parsed;
//   } catch {
//     return { messages: [] };
//   }
// }

// function writeFeedbackDb(data) {
//   writeJsonAtomic(FEEDBACK_DB_FILE, {
//     messages: Array.isArray(data?.messages) ? data.messages : [],
//   });
// }

// function buildInitial100() {
//   return Array.from({ length: 100 }, (_, i) => {
//     const id = i + 1;
//     const isPopular = id <= 30;
//     return {
//       id,
//       section: isPopular ? "popular" : "other",
//       title: isPopular ? `Популярное аниме #${id}` : `Аниме #${id}`,
//       description: "",
//       genre: "Экшен",
//       year: 2026,
//       rating: "8.5",
//       image: FALLBACK_IMAGE,
//       episodes: [],
//     };
//   });
// }

// function writeDb(data) {
//   writeJsonAtomic(DB_FILE, data);
// }

// function readDb() {
//   if (!fs.existsSync(DB_FILE)) {
//     const initial = { animeList: buildInitial100() };
//     writeDb(initial);
//     return initial;
//   }

//   try {
//     const raw = fs.readFileSync(DB_FILE, "utf8");
//     const parsed = JSON.parse(raw);
//     if (!parsed || !Array.isArray(parsed.animeList) || parsed.animeList.length === 0) {
//       const initial = { animeList: buildInitial100() };
//       writeDb(initial);
//       return initial;
//     }
//     return parsed;
//   } catch (err) {
//     console.error("Ошибка чтения anime-db.json:", err.message);
//     try {
//       fs.copyFileSync(DB_FILE, `${DB_FILE}.corrupt.${Date.now()}.bak`);
//     } catch {}
//     const initial = { animeList: buildInitial100() };
//     writeDb(initial);
//     return initial;
//   }
// }

// function checkAdmin(req, bodyPassword) {
//   const headerPass = req.headers["x-admin-password"];
//   const pass =
//     typeof headerPass === "string" && headerPass.length > 0
//       ? headerPass
//       : bodyPassword;
//   return Boolean(pass && String(pass) === String(ADMIN_PASSWORD));
// }

// app.get("/", (req, res) => {
//   res.json({ ok: true, message: "Anime backend is running" });
// });

// app.get("/api/secret-auth/status", (req, res) => {
//   const now = Date.now();
//   let state = readAuthState();
//   if (state.lockUntil > 0 && state.lockUntil <= now) {
//     state = { failedAttempts: 0, lockUntil: 0 };
//     writeAuthState(state);
//   }
//   return res.json(formatAuthPayload(state, now));
// });

// app.post("/api/secret-auth/login", (req, res) => {
//   const now = Date.now();
//   let state = readAuthState();

//   if (state.lockUntil > 0 && state.lockUntil <= now) {
//     state = { failedAttempts: 0, lockUntil: 0 };
//     writeAuthState(state);
//   }

//   if (state.lockUntil > now) {
//     return res.status(423).json({
//       ok: false,
//       message: "Доступ заблокирован на 24 часа.",
//       ...formatAuthPayload(state, now),
//     });
//   }

//   const inputLogin = String(req.body?.login || "")
//     .trim()
//     .toLowerCase();
//   const inputPassword = String(req.body?.password || "").trim();

//   if (
//     inputLogin === String(SECRET_LOGIN).trim().toLowerCase() &&
//     inputPassword === String(SECRET_PASSWORD).trim()
//   ) {
//     const cleanState = { failedAttempts: 0, lockUntil: 0 };
//     writeAuthState(cleanState);
//     return res.json({
//       ok: true,
//       ...formatAuthPayload(cleanState, now),
//     });
//   }

//   const nextAttempts = (Number(state.failedAttempts) || 0) + 1;

//   if (nextAttempts === 1) {
//     const nextState = { failedAttempts: 1, lockUntil: 0 };
//     writeAuthState(nextState);
//     return res.status(401).json({
//       ok: false,
//       message:
//         "Предупреждение: 1 раз неправильно. Если 3 раза напишете неправильно, заблокируется на 24 часа.",
//       ...formatAuthPayload(nextState, now),
//     });
//   }

//   if (nextAttempts === 2) {
//     const nextState = { failedAttempts: 2, lockUntil: 0 };
//     writeAuthState(nextState);
//     return res.status(401).json({
//       ok: false,
//       message:
//         "2 раз неправильно. Осталась 1 попытка — если напишете неправильно, заблокируется на 24 часа.",
//       ...formatAuthPayload(nextState, now),
//     });
//   }

//   const lockedState = {
//     failedAttempts: 0,
//     lockUntil: now + LOCK_DURATION_MS,
//   };
//   writeAuthState(lockedState);
//   return res.status(423).json({
//     ok: false,
//     message: "3 раз неправильно. Доступ заблокирован на 24 часа.",
//     ...formatAuthPayload(lockedState, now),
//   });
// });

// app.post("/api/feedback", (req, res) => {
//   const topic = String(req.body?.topic || "Обращение").trim();
//   const name = String(req.body?.name || "").trim();
//   const email = String(req.body?.email || "").trim();
//   const message = String(req.body?.message || "").trim();

//   if (!email || !message) {
//     return res
//       .status(400)
//       .json({ ok: false, error: "Укажите e-mail и текст сообщения" });
//   }

//   const db = readFeedbackDb();
//   const entry = {
//     id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
//     topic: topic || "Обращение",
//     name: name || "Аноним",
//     email,
//     message,
//     createdAt: new Date().toISOString(),
//   };

//   db.messages.unshift(entry);
//   writeFeedbackDb(db);

//   return res.status(201).json({ ok: true, item: entry, messages: db.messages });
// });

// app.get("/api/feedback", (req, res) => {
//   if (!checkAdmin(req, req.query?.adminPassword)) {
//     return res.status(401).json({ error: "Неверный пароль админа" });
//   }
//   const db = readFeedbackDb();
//   return res.json({ ok: true, messages: db.messages });
// });

// app.delete("/api/feedback/:id", (req, res) => {
//   if (!checkAdmin(req, req.body?.adminPassword)) {
//     return res.status(401).json({ error: "Неверный пароль админа" });
//   }
//   const targetId = String(req.params.id || "");
//   const db = readFeedbackDb();
//   const nextMessages = db.messages.filter((item) => String(item.id) !== targetId);
//   writeFeedbackDb({ messages: nextMessages });
//   return res.json({ ok: true, messages: nextMessages });
// });

// app.get("/api/anime", (req, res) => {
//   const db = readDb();
//   res.json(db.animeList);
// });

// app.get("/api/anime/:id", (req, res) => {
//   const id = Number(req.params.id);
//   if (!Number.isInteger(id) || id < 1 || id > 100) {
//     return res.status(400).json({ error: "ID должен быть от 1 до 100" });
//   }

//   const db = readDb();
//   const found = db.animeList.find((item) => Number(item.id) === id);
//   if (!found) {
//     return res.status(404).json({ error: "Слот не найден" });
//   }

//   return res.json(found);
// });

// app.post("/api/anime/:id", (req, res) => {
//   const id = Number(req.params.id);
//   const { adminPassword, updates } = req.body || {};

//   if (!checkAdmin(req, adminPassword)) {
//     return res.status(401).json({ error: "Неверный пароль админа" });
//   }

//   if (!Number.isInteger(id) || id < 1 || id > 100) {
//     return res.status(400).json({ error: "Номер слота должен быть от 1 до 100" });
//   }

//   const db = readDb();
//   const index = db.animeList.findIndex((item) => Number(item.id) === id);
//   if (index === -1) {
//     return res.status(404).json({ error: "Слот не найден" });
//   }

//   const current = db.animeList[index];
//   const u = updates && typeof updates === "object" ? updates : {};

//   const nextTitle =
//     typeof u.title === "string" && u.title.trim().length > 0
//       ? u.title.trim()
//       : current.title;

//   const nextDescription =
//     u.description !== undefined && u.description !== null
//       ? String(u.description)
//       : typeof current.description === "string"
//         ? current.description
//         : "";

//   const nextGenre =
//     typeof u.genre === "string" && u.genre.trim().length > 0
//       ? u.genre.trim()
//       : current.genre || "Экшен";

//   const nextYear =
//     u.year !== undefined && u.year !== null && !Number.isNaN(Number(u.year))
//       ? Number(u.year)
//       : current.year || 2026;

//   const nextRating =
//     typeof u.rating === "string" && u.rating.trim().length > 0
//       ? u.rating.trim()
//       : current.rating || "8.5";

//   const nextImage =
//     typeof u.image === "string" && u.image.trim().length > 0
//       ? u.image.trim()
//       : current.image || FALLBACK_IMAGE;

//   const currentEpisodes = Array.isArray(current.episodes)
//     ? current.episodes.map((ep) => ({
//         ...ep,
//         number: Number(ep.number),
//         poster:
//           typeof ep.poster === "string" && ep.poster.trim().length > 0
//             ? ep.poster.trim()
//             : nextImage,
//       }))
//     : [];

//   const updatedSlot = {
//     ...current,
//     id,
//     section: id <= 30 ? "popular" : "other",
//     title: nextTitle,
//     description: nextDescription,
//     genre: nextGenre,
//     year: nextYear,
//     rating: nextRating,
//     image: nextImage,
//     episodes: currentEpisodes,
//   };

//   db.animeList[index] = updatedSlot;
//   writeDb(db);

//   return res.json(updatedSlot);
// });

// app.post("/api/anime/:id/episode/:epNumber/poster", (req, res) => {
//   const id = Number(req.params.id);
//   const epNumber = Number(req.params.epNumber);
//   const { adminPassword, poster } = req.body || {};

//   if (!checkAdmin(req, adminPassword)) {
//     return res.status(401).json({ error: "Неверный пароль админа" });
//   }

//   if (!Number.isInteger(id) || id < 1 || id > 100) {
//     return res.status(400).json({ error: "Номер слота должен быть от 1 до 100" });
//   }

//   if (!Number.isInteger(epNumber) || epNumber < 1) {
//     return res.status(400).json({ error: "Некорректный номер серии" });
//   }

//   const db = readDb();
//   const index = db.animeList.findIndex((item) => Number(item.id) === id);
//   if (index === -1) {
//     return res.status(404).json({ error: "Слот не найден" });
//   }

//   const episodes = Array.isArray(db.animeList[index].episodes)
//     ? db.animeList[index].episodes.map((ep) => ({
//         ...ep,
//         number: Number(ep.number),
//       }))
//     : [];

//   const epIndex = episodes.findIndex((ep) => Number(ep.number) === epNumber);
//   if (epIndex === -1) {
//     return res.status(404).json({ error: "Серия не найдена" });
//   }

//   const fallbackPoster =
//     db.animeList[index].image && String(db.animeList[index].image).trim().length > 0
//       ? String(db.animeList[index].image).trim()
//       : FALLBACK_IMAGE;

//   episodes[epIndex] = {
//     ...episodes[epIndex],
//     number: epNumber,
//     poster:
//       typeof poster === "string" && poster.trim().length > 0
//         ? poster.trim()
//         : fallbackPoster,
//   };

//   db.animeList[index] = {
//     ...db.animeList[index],
//     episodes,
//   };

//   writeDb(db);
//   return res.json(db.animeList[index]);
// });

// app.post("/api/anime/:id/upload-video", (req, res) => {
//   const id = Number(req.params.id);
//   const rawFileName = path.basename(
//     decodeURIComponent(String(req.headers["x-file-name"] || "video.mp4"))
//   );
//   const epNumber = Math.max(1, Number(req.headers["x-episode-number"]) || 1);

//   if (!checkAdmin(req, "")) {
//     req.resume();
//     return res.status(401).json({ error: "Неверный пароль админа" });
//   }

//   if (!Number.isInteger(id) || id < 1 || id > 100) {
//     req.resume();
//     return res.status(400).json({ error: "Номер слота должен быть от 1 до 100" });
//   }

//   const contentLength = Number(req.headers["content-length"] || 0);
//   if (contentLength === 0) {
//     req.resume();
//     return res.status(400).json({ error: "Пустой видеофайл" });
//   }

//   const ext = path.extname(rawFileName).toLowerCase() || ".mp4";
//   const allowedExts = [".mp4", ".webm", ".mkv", ".mov", ".m4v", ".avi"];
//   const safeExt = allowedExts.includes(ext) ? ext : ".mp4";
//   const savedName = `anime_${id}_ep_${epNumber}_${Date.now()}${safeExt}`;
//   const outPath = path.join(UPLOADS_DIR, savedName);

//   const writeStream = fs.createWriteStream(outPath);
//   let responded = false;

//   req.on("error", () => {
//     writeStream.destroy();
//     fs.unlink(outPath, () => {});
//     if (!responded) {
//       responded = true;
//       res.status(500).json({ error: "Ошибка передачи файла" });
//     }
//   });

//   writeStream.on("error", () => {
//     fs.unlink(outPath, () => {});
//     if (!responded) {
//       responded = true;
//       res.status(500).json({ error: "Ошибка сохранения видеофайла" });
//     }
//   });

//   writeStream.on("finish", () => {
//     if (responded) return;
//     responded = true;

//     const fileUrl = `${getPublicBaseUrl(req)}/uploads/${savedName}`;
//     const db = readDb();
//     const index = db.animeList.findIndex((item) => Number(item.id) === id);

//     if (index === -1) {
//       return res.status(404).json({ error: "Слот не найден" });
//     }

//     const currentAnime = db.animeList[index];
//     const currentEpisodes = Array.isArray(currentAnime.episodes)
//       ? currentAnime.episodes.map((ep) => ({
//           ...ep,
//           number: Number(ep.number),
//         }))
//       : [];

//     const existingEp = currentEpisodes.find(
//       (ep) => Number(ep.number) === epNumber
//     );

//     const defaultPoster =
//       currentAnime.image && String(currentAnime.image).trim().length > 0
//         ? String(currentAnime.image).trim()
//         : FALLBACK_IMAGE;

//     const nextEpisodes = [
//       ...currentEpisodes.filter((ep) => Number(ep.number) !== epNumber),
//       {
//         number: epNumber,
//         title: existingEp?.title || `Серия ${epNumber}`,
//         videoUrl: fileUrl,
//         poster:
//           existingEp?.poster && String(existingEp.poster).trim().length > 0
//             ? String(existingEp.poster).trim()
//             : defaultPoster,
//       },
//     ].sort((a, b) => Number(a.number) - Number(b.number));

//     db.animeList[index] = {
//       ...currentAnime,
//       episodes: nextEpisodes,
//     };

//     writeDb(db);
//     return res.json({
//       fileUrl,
//       anime: db.animeList[index],
//     });
//   });

//   req.pipe(writeStream);
// });

// app.delete("/api/anime/:id/episode/:epNumber", (req, res) => {
//   const id = Number(req.params.id);
//   const epNumber = Number(req.params.epNumber);

//   if (!checkAdmin(req, req.body?.adminPassword)) {
//     return res.status(401).json({ error: "Неверный пароль админа" });
//   }

//   const db = readDb();
//   const index = db.animeList.findIndex((item) => Number(item.id) === id);
//   if (index === -1) {
//     return res.status(404).json({ error: "Слот не найден" });
//   }

//   const currentEpisodes = Array.isArray(db.animeList[index].episodes)
//     ? db.animeList[index].episodes
//     : [];

//   db.animeList[index] = {
//     ...db.animeList[index],
//     episodes: currentEpisodes.filter((ep) => Number(ep.number) !== epNumber),
//   };

//   writeDb(db);
//   return res.json(db.animeList[index]);
// });

// resetAuthStateOnStartup();

// app.listen(PORT, () => {
//   console.log(`Backend running on http://localhost:${PORT}`);
// });



require("dotenv").config();
const express = require("express");
const fs = require("fs");
const path = require("path");
const https = require("https");
const { S3Client } = require("@aws-sdk/client-s3");
const { Upload } = require("@aws-sdk/lib-storage");

const app = express();
const PORT = process.env.PORT || 4000;
const DB_FILE = path.join(__dirname, "anime-db.json");
const AUTH_STATE_FILE = path.join(__dirname, "auth-state.json");
const FEEDBACK_DB_FILE = path.join(__dirname, "feedback-db.json");
const UPLOADS_DIR = path.join(__dirname, "uploads");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "k_r_m_n_09";
const SECRET_LOGIN = process.env.SECRET_LOGIN || "ванпис";
const SECRET_PASSWORD = process.env.SECRET_PASSWORD || "kashkatai";
const LOCK_DURATION_MS = 24 * 60 * 60 * 1000;
const FALLBACK_IMAGE = "/klinokk.jpeg";

const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || "anime-videos";
const R2_PUBLIC_URL = String(
  process.env.R2_PUBLIC_URL || "https://pub-fec61b1c8e5e43d2b6ba7c2374caa9a6.r2.dev"
).replace(/\/+$/, "");
const R2_ENDPOINT = process.env.R2_ENDPOINT;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;

const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 25,
});

const s3Client =
  R2_ENDPOINT && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY
    ? new S3Client({
        region: "auto",
        endpoint: R2_ENDPOINT,
        requestHandler: {
          httpsAgent,
        },
        credentials: {
          accessKeyId: R2_ACCESS_KEY_ID,
          secretAccessKey: R2_SECRET_ACCESS_KEY,
        },
      })
    : null;

app.set("trust proxy", 1);

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-admin-password, x-secret-login, x-secret-password, x-file-name, x-episode-number"
  );
  res.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.header("Pragma", "no-cache");
  res.header("Expires", "0");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

app.use("/uploads", express.static(UPLOADS_DIR));
app.use(express.json({ limit: "10mb" }));

function writeJsonAtomic(filePath, data) {
  const tmpFile = `${filePath}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpFile, filePath);
}

const DEFAULT_AUTH_STATE = { failedAttempts: 0, lockUntil: 0 };

function resetAuthStateOnStartup() {
  writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
}

function readAuthState() {
  if (!fs.existsSync(AUTH_STATE_FILE)) {
    writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
    return { ...DEFAULT_AUTH_STATE };
  }
  try {
    const raw = fs.readFileSync(AUTH_STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      failedAttempts: Number(parsed?.failedAttempts) || 0,
      lockUntil: Number(parsed?.lockUntil) || 0,
    };
  } catch {
    writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
    return { ...DEFAULT_AUTH_STATE };
  }
}

function writeAuthState(state) {
  writeJsonAtomic(AUTH_STATE_FILE, {
    failedAttempts: Number(state.failedAttempts) || 0,
    lockUntil: Number(state.lockUntil) || 0,
  });
}

function formatAuthPayload(state, now = Date.now()) {
  const isLocked = Number(state.lockUntil) > now;
  const remainingMs = isLocked ? Math.max(0, Number(state.lockUntil) - now) : 0;
  return {
    isLocked,
    lockUntil: isLocked ? Number(state.lockUntil) : 0,
    remainingMs,
    failedAttempts: Number(state.failedAttempts) || 0,
  };
}

function readFeedbackDb() {
  if (!fs.existsSync(FEEDBACK_DB_FILE)) {
    const initial = { messages: [] };
    writeJsonAtomic(FEEDBACK_DB_FILE, initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(FEEDBACK_DB_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.messages)) {
      return { messages: [] };
    }
    return parsed;
  } catch {
    return { messages: [] };
  }
}

function writeFeedbackDb(data) {
  writeJsonAtomic(FEEDBACK_DB_FILE, {
    messages: Array.isArray(data?.messages) ? data.messages : [],
  });
}

function buildInitial100() {
  return Array.from({ length: 100 }, (_, i) => {
    const id = i + 1;
    const isPopular = id <= 30;
    return {
      id,
      section: isPopular ? "popular" : "other",
      title: isPopular ? `Популярное аниме #${id}` : `Аниме #${id}`,
      description: "",
      genre: "Экшен",
      year: 2026,
      rating: "8.5",
      image: FALLBACK_IMAGE,
      episodes: [],
    };
  });
}

function writeDb(data) {
  writeJsonAtomic(DB_FILE, data);
}

function readDb() {
  if (!fs.existsSync(DB_FILE)) {
    const initial = { animeList: buildInitial100() };
    writeDb(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.animeList) || parsed.animeList.length === 0) {
      const initial = { animeList: buildInitial100() };
      writeDb(initial);
      return initial;
    }
    return parsed;
  } catch (err) {
    console.error("Ошибка чтения anime-db.json:", err.message);
    try {
      fs.copyFileSync(DB_FILE, `${DB_FILE}.corrupt.${Date.now()}.bak`);
    } catch {}
    const initial = { animeList: buildInitial100() };
    writeDb(initial);
    return initial;
  }
}

function checkAdmin(req, bodyPassword) {
  const headerPass = req.headers["x-admin-password"];
  const pass =
    typeof headerPass === "string" && headerPass.length > 0
      ? headerPass
      : bodyPassword;
  return Boolean(pass && String(pass) === String(ADMIN_PASSWORD));
}

function getContentTypeByExt(ext) {
  const map = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".mov": "video/quicktime",
    ".m4v": "video/x-m4v",
    ".avi": "video/x-msvideo",
  };
  return map[ext] || "video/mp4";
}

app.get("/", (req, res) => {
  res.json({ ok: true, message: "Anime backend is running" });
});

app.get("/api/secret-auth/status", (req, res) => {
  const now = Date.now();
  let state = readAuthState();
  if (state.lockUntil > 0 && state.lockUntil <= now) {
    state = { failedAttempts: 0, lockUntil: 0 };
    writeAuthState(state);
  }
  return res.json(formatAuthPayload(state, now));
});

app.post("/api/secret-auth/login", (req, res) => {
  const now = Date.now();
  let state = readAuthState();

  if (state.lockUntil > 0 && state.lockUntil <= now) {
    state = { failedAttempts: 0, lockUntil: 0 };
    writeAuthState(state);
  }

  if (state.lockUntil > now) {
    return res.status(423).json({
      ok: false,
      message: "Доступ заблокирован на 24 часа.",
      ...formatAuthPayload(state, now),
    });
  }

  const inputLogin = String(req.body?.login || "")
    .trim()
    .toLowerCase();
  const inputPassword = String(req.body?.password || "").trim();

  if (
    inputLogin === String(SECRET_LOGIN).trim().toLowerCase() &&
    inputPassword === String(SECRET_PASSWORD).trim()
  ) {
    const cleanState = { failedAttempts: 0, lockUntil: 0 };
    writeAuthState(cleanState);
    return res.json({
      ok: true,
      ...formatAuthPayload(cleanState, now),
    });
  }

  const nextAttempts = (Number(state.failedAttempts) || 0) + 1;

  if (nextAttempts === 1) {
    const nextState = { failedAttempts: 1, lockUntil: 0 };
    writeAuthState(nextState);
    return res.status(401).json({
      ok: false,
      message:
        "Предупреждение: 1 раз неправильно. Если 3 раза напишете неправильно, заблокируется на 24 часа.",
      ...formatAuthPayload(nextState, now),
    });
  }

  if (nextAttempts === 2) {
    const nextState = { failedAttempts: 2, lockUntil: 0 };
    writeAuthState(nextState);
    return res.status(401).json({
      ok: false,
      message:
        "2 раз неправильно. Осталась 1 попытка — если напишете неправильно, заблокируется на 24 часа.",
      ...formatAuthPayload(nextState, now),
    });
  }

  const lockedState = {
    failedAttempts: 0,
    lockUntil: now + LOCK_DURATION_MS,
  };
  writeAuthState(lockedState);
  return res.status(423).json({
    ok: false,
    message: "3 раз неправильно. Доступ заблокирован на 24 часа.",
    ...formatAuthPayload(lockedState, now),
  });
});

app.post("/api/feedback", (req, res) => {
  const topic = String(req.body?.topic || "Обращение").trim();
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim();
  const message = String(req.body?.message || "").trim();

  if (!email || !message) {
    return res
      .status(400)
      .json({ ok: false, error: "Укажите e-mail и текст сообщения" });
  }

  const db = readFeedbackDb();
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    topic: topic || "Обращение",
    name: name || "Аноним",
    email,
    message,
    createdAt: new Date().toISOString(),
  };

  db.messages.unshift(entry);
  writeFeedbackDb(db);

  return res.status(201).json({ ok: true, item: entry, messages: db.messages });
});

app.get("/api/feedback", (req, res) => {
  if (!checkAdmin(req, req.query?.adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }
  const db = readFeedbackDb();
  return res.json({ ok: true, messages: db.messages });
});

app.delete("/api/feedback/:id", (req, res) => {
  if (!checkAdmin(req, req.body?.adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }
  const targetId = String(req.params.id || "");
  const db = readFeedbackDb();
  const nextMessages = db.messages.filter((item) => String(item.id) !== targetId);
  writeFeedbackDb({ messages: nextMessages });
  return res.json({ ok: true, messages: nextMessages });
});

app.get("/api/anime", (req, res) => {
  const db = readDb();
  res.json(db.animeList);
});

app.get("/api/anime/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 100) {
    return res.status(400).json({ error: "ID должен быть от 1 до 100" });
  }

  const db = readDb();
  const found = db.animeList.find((item) => Number(item.id) === id);
  if (!found) {
    return res.status(404).json({ error: "Слот не найден" });
  }

  return res.json(found);
});

app.post("/api/anime/:id", (req, res) => {
  const id = Number(req.params.id);
  const { adminPassword, updates } = req.body || {};

  if (!checkAdmin(req, adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  if (!Number.isInteger(id) || id < 1 || id > 100) {
    return res.status(400).json({ error: "Номер слота должен быть от 1 до 100" });
  }

  const db = readDb();
  const index = db.animeList.findIndex((item) => Number(item.id) === id);
  if (index === -1) {
    return res.status(404).json({ error: "Слот не найден" });
  }

  const current = db.animeList[index];
  const u = updates && typeof updates === "object" ? updates : {};

  const nextTitle =
    typeof u.title === "string" && u.title.trim().length > 0
      ? u.title.trim()
      : current.title;

  const nextDescription =
    u.description !== undefined && u.description !== null
      ? String(u.description)
      : typeof current.description === "string"
        ? current.description
        : "";

  const nextGenre =
    typeof u.genre === "string" && u.genre.trim().length > 0
      ? u.genre.trim()
      : current.genre || "Экшен";

  const nextYear =
    u.year !== undefined && u.year !== null && !Number.isNaN(Number(u.year))
      ? Number(u.year)
      : current.year || 2026;

  const nextRating =
    typeof u.rating === "string" && u.rating.trim().length > 0
      ? u.rating.trim()
      : current.rating || "8.5";

  const nextImage =
    typeof u.image === "string" && u.image.trim().length > 0
      ? u.image.trim()
      : current.image || FALLBACK_IMAGE;

  const currentEpisodes = Array.isArray(current.episodes)
    ? current.episodes.map((ep) => ({
        ...ep,
        number: Number(ep.number),
        poster:
          typeof ep.poster === "string" && ep.poster.trim().length > 0
            ? ep.poster.trim()
            : nextImage,
      }))
    : [];

  const updatedSlot = {
    ...current,
    id,
    section: id <= 30 ? "popular" : "other",
    title: nextTitle,
    description: nextDescription,
    genre: nextGenre,
    year: nextYear,
    rating: nextRating,
    image: nextImage,
    episodes: currentEpisodes,
  };

  db.animeList[index] = updatedSlot;
  writeDb(db);

  return res.json(updatedSlot);
});

app.post("/api/anime/:id/episode/:epNumber/poster", (req, res) => {
  const id = Number(req.params.id);
  const epNumber = Number(req.params.epNumber);
  const { adminPassword, poster } = req.body || {};

  if (!checkAdmin(req, adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  if (!Number.isInteger(id) || id < 1 || id > 100) {
    return res.status(400).json({ error: "Номер слота должен быть от 1 до 100" });
  }

  if (!Number.isInteger(epNumber) || epNumber < 1) {
    return res.status(400).json({ error: "Некорректный номер серии" });
  }

  const db = readDb();
  const index = db.animeList.findIndex((item) => Number(item.id) === id);
  if (index === -1) {
    return res.status(404).json({ error: "Слот не найден" });
  }

  const episodes = Array.isArray(db.animeList[index].episodes)
    ? db.animeList[index].episodes.map((ep) => ({
        ...ep,
        number: Number(ep.number),
      }))
    : [];

  const epIndex = episodes.findIndex((ep) => Number(ep.number) === epNumber);
  if (epIndex === -1) {
    return res.status(404).json({ error: "Серия не найдена" });
  }

  const fallbackPoster =
    db.animeList[index].image && String(db.animeList[index].image).trim().length > 0
      ? String(db.animeList[index].image).trim()
      : FALLBACK_IMAGE;

  episodes[epIndex] = {
    ...episodes[epIndex],
    number: epNumber,
    poster:
      typeof poster === "string" && poster.trim().length > 0
        ? poster.trim()
        : fallbackPoster,
  };

  db.animeList[index] = {
    ...db.animeList[index],
    episodes,
  };

  writeDb(db);
  return res.json(db.animeList[index]);
});

app.post("/api/anime/:id/upload-video", async (req, res) => {
  const startedAt = Date.now();
  const id = Number(req.params.id);
  const rawFileName = path.basename(
    decodeURIComponent(String(req.headers["x-file-name"] || "video.mp4"))
  );
  const epNumber = Math.max(1, Number(req.headers["x-episode-number"]) || 1);

  if (!checkAdmin(req, "")) {
    req.resume();
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  if (!s3Client) {
    req.resume();
    return res.status(500).json({
      error: "Не заданы переменные R2_ENDPOINT, R2_ACCESS_KEY_ID или R2_SECRET_ACCESS_KEY в .env",
    });
  }

  if (!Number.isInteger(id) || id < 1 || id > 100) {
    req.resume();
    return res.status(400).json({ error: "Номер слота должен быть от 1 до 100" });
  }

  const contentLength = Number(req.headers["content-length"] || 0);
  if (contentLength === 0) {
    req.resume();
    return res.status(400).json({ error: "Пустой видеофайл" });
  }

  const ext = path.extname(rawFileName).toLowerCase() || ".mp4";
  const allowedExts = [".mp4", ".webm", ".mkv", ".mov", ".m4v", ".avi"];
  const safeExt = allowedExts.includes(ext) ? ext : ".mp4";
  const savedName = `anime_${id}_ep_${epNumber}_${Date.now()}${safeExt}`;
  const r2Key = `episodes/${savedName}`;

  console.log(
    `[R2] Старт загрузки: ${r2Key} (${(contentLength / (1024 * 1024)).toFixed(2)} MB)`
  );

  try {
    const upload = new Upload({
      client: s3Client,
      queueSize: 4,
      partSize: 1024 * 1024 * 8,
      leavePartsOnError: false,
      params: {
        Bucket: R2_BUCKET_NAME,
        Key: r2Key,
        Body: req,
        ContentType: getContentTypeByExt(safeExt),
        ...(contentLength > 0 ? { ContentLength: contentLength } : {}),
      },
    });

    await upload.done();

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`[R2] Успешно загружено за ${elapsedSec} сек: ${r2Key}`);

    const fileUrl = `${R2_PUBLIC_URL}/${r2Key}`;
    const db = readDb();
    const index = db.animeList.findIndex((item) => Number(item.id) === id);

    if (index === -1) {
      return res.status(404).json({ error: "Слот не найден" });
    }

    const currentAnime = db.animeList[index];
    const currentEpisodes = Array.isArray(currentAnime.episodes)
      ? currentAnime.episodes.map((ep) => ({
          ...ep,
          number: Number(ep.number),
        }))
      : [];

    const existingEp = currentEpisodes.find(
      (ep) => Number(ep.number) === epNumber
    );

    const defaultPoster =
      currentAnime.image && String(currentAnime.image).trim().length > 0
        ? String(currentAnime.image).trim()
        : FALLBACK_IMAGE;

    const nextEpisodes = [
      ...currentEpisodes.filter((ep) => Number(ep.number) !== epNumber),
      {
        number: epNumber,
        title: existingEp?.title || `Серия ${epNumber}`,
        videoUrl: fileUrl,
        poster:
          existingEp?.poster && String(existingEp.poster).trim().length > 0
            ? String(existingEp.poster).trim()
            : defaultPoster,
      },
    ].sort((a, b) => Number(a.number) - Number(b.number));

    db.animeList[index] = {
      ...currentAnime,
      episodes: nextEpisodes,
    };

    writeDb(db);
    return res.json({
      fileUrl,
      anime: db.animeList[index],
    });
  } catch (err) {
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.error(`[R2] Ошибка загрузки (${elapsedSec} сек):`, err);
    return res.status(500).json({ error: "Ошибка загрузки видео в R2" });
  }
});

app.delete("/api/anime/:id/episode/:epNumber", (req, res) => {
  const id = Number(req.params.id);
  const epNumber = Number(req.params.epNumber);

  if (!checkAdmin(req, req.body?.adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  const db = readDb();
  const index = db.animeList.findIndex((item) => Number(item.id) === id);
  if (index === -1) {
    return res.status(404).json({ error: "Слот не найден" });
  }

  const currentEpisodes = Array.isArray(db.animeList[index].episodes)
    ? db.animeList[index].episodes
    : [];

  db.animeList[index] = {
    ...db.animeList[index],
    episodes: currentEpisodes.filter((ep) => Number(ep.number) !== epNumber),
  };

  writeDb(db);
  return res.json(db.animeList[index]);
});

resetAuthStateOnStartup();

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});