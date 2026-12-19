require("dotenv").config();
const express = require("express");
const fs = require("fs");
const path = require("path");
const https = require("https");
const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} = require("@aws-sdk/client-s3");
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
const MAX_SEASONS = 10;

const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || "anime-videos";
const R2_PUBLIC_URL = String(
  process.env.R2_PUBLIC_URL ||
    "https://pub-fec61b1c8e5e43d2b6ba7c2374caa9a6.r2.dev"
).replace(/\/+$/, "");
const R2_ENDPOINT = process.env.R2_ENDPOINT;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;

const R2_ANIME_DB_KEY = process.env.R2_ANIME_DB_KEY || "db/anime-db.json";
const R2_FEEDBACK_DB_KEY =
  process.env.R2_FEEDBACK_DB_KEY || "db/feedback-db.json";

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
  res.header(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, DELETE, OPTIONS"
  );
  res.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-admin-password, x-secret-login, x-secret-password, x-file-name, x-episode-number, x-season-number"
  );
  res.header(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  res.header("Pragma", "no-cache");
  res.header("Expires", "0");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

app.use("/uploads", express.static(UPLOADS_DIR));
app.use(express.json({ limit: "10mb" }));

function clampSeason(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(MAX_SEASONS, Math.floor(num));
}

function writeJsonAtomic(filePath, data) {
  const tmpFile = `${filePath}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpFile, filePath);
}

function cloneJson(data) {
  return JSON.parse(JSON.stringify(data));
}

async function streamToString(body) {
  if (!body) return "";
  if (typeof body.transformToString === "function") {
    return body.transformToString();
  }
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJsonFromR2(key) {
  if (!s3Client) return { status: "error", data: null };
  try {
    const res = await s3Client.send(
      new GetObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
      })
    );
    const raw = await streamToString(res.Body);
    if (!raw) return { status: "missing", data: null };
    return { status: "ok", data: JSON.parse(raw) };
  } catch (err) {
    const code = err?.name || err?.Code || err?.$metadata?.httpStatusCode;
    if (code === "NoSuchKey" || code === 404) {
      return { status: "missing", data: null };
    }
    console.error(`[R2 DB] Ошибка чтения ${key}:`, err?.message || err);
    return { status: "error", data: null };
  }
}

async function writeJsonToR2(key, data) {
  if (!s3Client) return false;
  try {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
        Body: JSON.stringify(data, null, 2),
        ContentType: "application/json; charset=utf-8",
        CacheControl: "no-store",
      })
    );
    return true;
  } catch (err) {
    console.error(`[R2 DB] Ошибка записи ${key}:`, err?.message || err);
    return false;
  }
}

let animeMutex = Promise.resolve();
function withAnimeLock(fn) {
  const run = animeMutex.then(fn, fn);
  animeMutex = run.catch(() => {});
  return run;
}

let feedbackMutex = Promise.resolve();
function withFeedbackLock(fn) {
  const run = feedbackMutex.then(fn, fn);
  feedbackMutex = run.catch(() => {});
  return run;
}

let animeCache = null;
let feedbackCache = null;

const DEFAULT_AUTH_STATE = { failedAttempts: 0, lockUntil: 0 };

function resetAuthStateOnStartup() {
  try {
    writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
  } catch {}
}

function readAuthState() {
  if (!fs.existsSync(AUTH_STATE_FILE)) {
    try {
      writeJsonAtomic(AUTH_STATE_FILE, DEFAULT_AUTH_STATE);
    } catch {}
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
    return { ...DEFAULT_AUTH_STATE };
  }
}

function writeAuthState(state) {
  try {
    writeJsonAtomic(AUTH_STATE_FILE, {
      failedAttempts: Number(state.failedAttempts) || 0,
      lockUntil: Number(state.lockUntil) || 0,
    });
  } catch {}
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

function buildEmpty100() {
  return Array.from({ length: 100 }, (_, i) => {
    const id = i + 1;
    return {
      id,
      section: id <= 30 ? "popular" : "other",
      title: "",
      description: "",
      genre: "",
      year: null,
      rating: "",
      image: "",
      episodes: [],
    };
  });
}

function normalizeAnimeList(list) {
  const base = buildEmpty100();
  if (!Array.isArray(list)) return base;

  const byId = new Map();
  for (const item of list) {
    const id = Number(item?.id);
    if (Number.isInteger(id) && id >= 1 && id <= 100) {
      byId.set(id, item);
    }
  }

  return base.map((emptySlot) => {
    const src = byId.get(emptySlot.id);
    if (!src) return emptySlot;
    const episodes = Array.isArray(src.episodes)
      ? src.episodes
          .map((ep) => ({
            ...ep,
            number: Number(ep?.number),
            season: clampSeason(ep?.season ?? 1),
            title: typeof ep?.title === "string" ? ep.title : "",
            videoUrl: typeof ep?.videoUrl === "string" ? ep.videoUrl : "",
            poster: typeof ep?.poster === "string" ? ep.poster : "",
          }))
          .filter((ep) => Number.isInteger(ep.number) && ep.number >= 1)
          .sort((a, b) => {
            if (a.season !== b.season) return a.season - b.season;
            return a.number - b.number;
          })
      : [];

    return {
      id: emptySlot.id,
      section: emptySlot.id <= 30 ? "popular" : "other",
      title: typeof src.title === "string" ? src.title : "",
      description: typeof src.description === "string" ? src.description : "",
      genre: typeof src.genre === "string" ? src.genre : "",
      year:
        src.year !== undefined && src.year !== null && src.year !== ""
          ? Number(src.year)
          : null,
      rating: src.rating !== undefined && src.rating !== null ? String(src.rating) : "",
      image: typeof src.image === "string" ? src.image : "",
      episodes,
    };
  });
}

function readLocalAnimeDb() {
  if (!fs.existsSync(DB_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (Array.isArray(parsed?.animeList)) {
      return { animeList: normalizeAnimeList(parsed.animeList) };
    }
  } catch (err) {
    console.error("Ошибка чтения локального anime-db.json:", err.message);
  }
  return null;
}

function readLocalFeedbackDb() {
  if (!fs.existsSync(FEEDBACK_DB_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(FEEDBACK_DB_FILE, "utf8"));
    if (Array.isArray(parsed?.messages)) {
      return { messages: parsed.messages };
    }
  } catch (err) {
    console.error("Ошибка чтения локального feedback-db.json:", err.message);
  }
  return null;
}

async function initAnimeDatabase() {
  const remote = await readJsonFromR2(R2_ANIME_DB_KEY);
  if (remote.status === "ok" && Array.isArray(remote.data?.animeList)) {
    animeCache = { animeList: normalizeAnimeList(remote.data.animeList) };
    try {
      writeJsonAtomic(DB_FILE, animeCache);
    } catch {}
    console.log(`[R2 DB] Загружен ${R2_ANIME_DB_KEY}`);
    return;
  }

  if (remote.status === "error") {
    const localAnime = readLocalAnimeDb();
    if (localAnime) {
      animeCache = localAnime;
      console.warn(
        `[R2 DB] Ошибка чтения ${R2_ANIME_DB_KEY} — используется локальный кеш БЕЗ перезаписи R2`
      );
      return;
    }
    throw new Error(`Не удалось прочитать ${R2_ANIME_DB_KEY} из R2`);
  }

  const localAnime = readLocalAnimeDb();
  animeCache = localAnime || { animeList: buildEmpty100() };
  try {
    writeJsonAtomic(DB_FILE, animeCache);
  } catch {}
  const saved = await writeJsonToR2(R2_ANIME_DB_KEY, animeCache);
  console.log(
    `[R2 DB] Инициализирован пустой ${R2_ANIME_DB_KEY} (в R2: ${saved ? "ok" : "fail"})`
  );
}

async function initFeedbackDatabase() {
  const remote = await readJsonFromR2(R2_FEEDBACK_DB_KEY);
  if (remote.status === "ok" && Array.isArray(remote.data?.messages)) {
    feedbackCache = { messages: remote.data.messages };
    try {
      writeJsonAtomic(FEEDBACK_DB_FILE, feedbackCache);
    } catch {}
    console.log(`[R2 DB] Загружен ${R2_FEEDBACK_DB_KEY}`);
    return;
  }

  if (remote.status === "error") {
    const localFeedback = readLocalFeedbackDb();
    if (localFeedback) {
      feedbackCache = localFeedback;
      console.warn(
        `[R2 DB] Ошибка чтения ${R2_FEEDBACK_DB_KEY} — используется локальный кеш БЕЗ перезаписи R2`
      );
      return;
    }
    feedbackCache = { messages: [] };
    return;
  }

  const localFeedback = readLocalFeedbackDb();
  feedbackCache = localFeedback || { messages: [] };
  try {
    writeJsonAtomic(FEEDBACK_DB_FILE, feedbackCache);
  } catch {}
  const saved = await writeJsonToR2(R2_FEEDBACK_DB_KEY, feedbackCache);
  console.log(
    `[R2 DB] Инициализирован ${R2_FEEDBACK_DB_KEY} (в R2: ${saved ? "ok" : "fail"})`
  );
}

async function initDatabases() {
  await initAnimeDatabase();
  await initFeedbackDatabase();
}

async function mutateAnimeDb(mutator) {
  return withAnimeLock(async () => {
    const remote = await readJsonFromR2(R2_ANIME_DB_KEY);
    if (remote.status === "error") {
      throw new Error("Не удалось прочитать актуальную базу из R2");
    }

    const baseDb =
      remote.status === "ok" && Array.isArray(remote.data?.animeList)
        ? { animeList: normalizeAnimeList(remote.data.animeList) }
        : animeCache || { animeList: buildEmpty100() };

    const draft = cloneJson(baseDb);
    const result = await mutator(draft);
    const rawNextDb = result && result.db ? result.db : result;

    if (!rawNextDb || !Array.isArray(rawNextDb.animeList)) {
      throw new Error("Некорректная структура animeList");
    }

    const nextDb = { animeList: normalizeAnimeList(rawNextDb.animeList) };
    const saved = await writeJsonToR2(R2_ANIME_DB_KEY, nextDb);
    if (!saved) {
      throw new Error("Не удалось сохранить anime-db.json в R2");
    }

    animeCache = nextDb;
    try {
      writeJsonAtomic(DB_FILE, nextDb);
    } catch {}

    return result && "value" in result ? result.value : nextDb;
  });
}

async function mutateFeedbackDb(mutator) {
  return withFeedbackLock(async () => {
    const remote = await readJsonFromR2(R2_FEEDBACK_DB_KEY);
    if (remote.status === "error") {
      throw new Error("Не удалось прочитать актуальный feedback из R2");
    }

    const baseDb =
      remote.status === "ok" && Array.isArray(remote.data?.messages)
        ? { messages: remote.data.messages }
        : feedbackCache || { messages: [] };

    const draft = cloneJson(baseDb);
    const result = await mutator(draft);
    const nextDb = {
      messages: Array.isArray(result?.messages) ? result.messages : [],
    };

    const saved = await writeJsonToR2(R2_FEEDBACK_DB_KEY, nextDb);
    if (!saved) {
      throw new Error("Не удалось сохранить feedback-db.json в R2");
    }

    feedbackCache = nextDb;
    try {
      writeJsonAtomic(FEEDBACK_DB_FILE, nextDb);
    } catch {}

    return nextDb;
  });
}

async function getAnimeDb() {
  const remote = await readJsonFromR2(R2_ANIME_DB_KEY);
  if (remote.status === "ok" && Array.isArray(remote.data?.animeList)) {
    animeCache = { animeList: normalizeAnimeList(remote.data.animeList) };
    return animeCache;
  }
  if (remote.status === "missing") {
    animeCache = { animeList: buildEmpty100() };
    return animeCache;
  }
  if (animeCache) {
    return animeCache;
  }
  throw new Error("R2_READ_FAILED");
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

app.post("/api/feedback", async (req, res) => {
  const topic = String(req.body?.topic || "Обращение").trim();
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim();
  const message = String(req.body?.message || "").trim();

  if (!email || !message) {
    return res
      .status(400)
      .json({ ok: false, error: "Укажите e-mail и текст сообщения" });
  }

  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    topic: topic || "Обращение",
    name: name || "Аноним",
    email,
    message,
    createdAt: new Date().toISOString(),
  };

  try {
    const nextDb = await mutateFeedbackDb((db) => ({
      messages: [entry, ...(db.messages || [])],
    }));

    return res
      .status(201)
      .json({ ok: true, item: entry, messages: nextDb.messages });
  } catch {
    return res
      .status(502)
      .json({ ok: false, error: "Не удалось сохранить сообщение в R2" });
  }
});

app.get("/api/feedback", async (req, res) => {
  if (!checkAdmin(req, req.query?.adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }
  const remote = await readJsonFromR2(R2_FEEDBACK_DB_KEY);
  if (remote.status === "ok" && Array.isArray(remote.data?.messages)) {
    feedbackCache = { messages: remote.data.messages };
  }
  return res.json({ ok: true, messages: feedbackCache?.messages || [] });
});

app.delete("/api/feedback/:id", async (req, res) => {
  if (!checkAdmin(req, req.body?.adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }
  const targetId = String(req.params.id || "");
  try {
    const nextDb = await mutateFeedbackDb((db) => ({
      messages: (db.messages || []).filter(
        (item) => String(item.id) !== targetId
      ),
    }));
    return res.json({ ok: true, messages: nextDb.messages });
  } catch {
    return res
      .status(502)
      .json({ ok: false, error: "Не удалось удалить сообщение в R2" });
  }
});

app.get("/api/anime", async (req, res) => {
  try {
    const db = await getAnimeDb();
    res.json(db.animeList);
  } catch {
    res.status(502).json({ error: "Не удалось прочитать базу из R2" });
  }
});

app.get("/api/anime/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 100) {
    return res.status(400).json({ error: "ID должен быть от 1 до 100" });
  }

  try {
    const db = await getAnimeDb();
    const found = db.animeList.find((item) => Number(item.id) === id);
    if (!found) {
      return res.status(404).json({ error: "Слот не найден" });
    }
    return res.json(found);
  } catch {
    return res.status(502).json({ error: "Не удалось прочитать базу из R2" });
  }
});

app.post("/api/anime/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { adminPassword, updates } = req.body || {};

  if (!checkAdmin(req, adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  if (!Number.isInteger(id) || id < 1 || id > 100) {
    return res
      .status(400)
      .json({ error: "Номер слота должен быть от 1 до 100" });
  }

  try {
    const updatedSlot = await mutateAnimeDb((db) => {
      const index = db.animeList.findIndex((item) => Number(item.id) === id);
      if (index === -1) {
        return { db, value: null };
      }

      const current = db.animeList[index];
      const u = updates && typeof updates === "object" ? updates : {};

      const nextTitle =
        typeof u.title === "string" ? u.title.trim() : current.title || "";

      const nextDescription =
        u.description !== undefined && u.description !== null
          ? String(u.description)
          : current.description || "";

      const nextGenre =
        typeof u.genre === "string" ? u.genre.trim() : current.genre || "";

      const nextYear =
        u.year !== undefined &&
        u.year !== null &&
        u.year !== "" &&
        !Number.isNaN(Number(u.year))
          ? Number(u.year)
          : current.year ?? null;

      const nextRating =
        u.rating !== undefined && u.rating !== null
          ? String(u.rating).trim()
          : current.rating || "";

      const nextImage =
        typeof u.image === "string" ? u.image.trim() : current.image || "";

      const currentEpisodes = Array.isArray(current.episodes)
        ? current.episodes.map((ep) => ({
            ...ep,
            number: Number(ep.number),
            season: clampSeason(ep.season ?? 1),
            poster: typeof ep.poster === "string" ? ep.poster.trim() : "",
          }))
        : [];

      const slot = {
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

      db.animeList[index] = slot;
      return { db, value: slot };
    });

    if (!updatedSlot) {
      return res.status(404).json({ error: "Слот не найден" });
    }
    return res.json(updatedSlot);
  } catch (err) {
    console.error("[R2 DB] Ошибка сохранения карточки:", err?.message || err);
    return res
      .status(502)
      .json({ error: "Не удалось сохранить карточку в R2" });
  }
});

app.post("/api/anime/:id/episode/:epNumber/poster", async (req, res) => {
  const id = Number(req.params.id);
  const epNumber = Number(req.params.epNumber);
  const { adminPassword, poster, season } = req.body || {};
  const hasSeason =
    season !== undefined || req.query?.season !== undefined;
  const seasonNum = clampSeason(season ?? req.query?.season ?? 1);

  if (!checkAdmin(req, adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  if (!Number.isInteger(id) || id < 1 || id > 100) {
    return res
      .status(400)
      .json({ error: "Номер слота должен быть от 1 до 100" });
  }

  if (!Number.isInteger(epNumber) || epNumber < 1) {
    return res.status(400).json({ error: "Некорректный номер серии" });
  }

  try {
    const result = await mutateAnimeDb((db) => {
      const index = db.animeList.findIndex((item) => Number(item.id) === id);
      if (index === -1) {
        return { db, value: { error: "Слот не найден", status: 404 } };
      }

      const episodes = Array.isArray(db.animeList[index].episodes)
        ? db.animeList[index].episodes.map((ep) => ({
            ...ep,
            number: Number(ep.number),
            season: clampSeason(ep.season ?? 1),
          }))
        : [];

      let epIndex = episodes.findIndex(
        (ep) => ep.season === seasonNum && Number(ep.number) === epNumber
      );
      if (epIndex === -1 && !hasSeason) {
        epIndex = episodes.findIndex((ep) => Number(ep.number) === epNumber);
      }
      if (epIndex === -1) {
        return { db, value: { error: "Серия не найдена", status: 404 } };
      }

      episodes[epIndex] = {
        ...episodes[epIndex],
        number: epNumber,
        season: episodes[epIndex].season || seasonNum,
        poster: typeof poster === "string" ? poster.trim() : "",
      };

      db.animeList[index] = {
        ...db.animeList[index],
        episodes,
      };

      return { db, value: { anime: db.animeList[index] } };
    });

    if (result?.error) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json(result.anime);
  } catch (err) {
    console.error("[R2 DB] Ошибка сохранения постера:", err?.message || err);
    return res.status(502).json({ error: "Не удалось сохранить постер в R2" });
  }
});

app.post("/api/anime/:id/upload-video", async (req, res) => {
  const startedAt = Date.now();
  const id = Number(req.params.id);
  const rawFileName = path.basename(
    decodeURIComponent(String(req.headers["x-file-name"] || "video.mp4"))
  );
  const seasonNum = clampSeason(req.headers["x-season-number"] ?? 1);
  const epNumber = Math.max(1, Number(req.headers["x-episode-number"]) || 1);

  if (!checkAdmin(req, "")) {
    req.resume();
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  if (!s3Client) {
    req.resume();
    return res.status(500).json({
      error:
        "Не заданы переменные R2_ENDPOINT, R2_ACCESS_KEY_ID или R2_SECRET_ACCESS_KEY в .env",
    });
  }

  if (!Number.isInteger(id) || id < 1 || id > 100) {
    req.resume();
    return res
      .status(400)
      .json({ error: "Номер слота должен быть от 1 до 100" });
  }

  const contentLength = Number(req.headers["content-length"] || 0);
  if (contentLength === 0) {
    req.resume();
    return res.status(400).json({ error: "Пустой видеофайл" });
  }

  const ext = path.extname(rawFileName).toLowerCase() || ".mp4";
  const allowedExts = [".mp4", ".webm", ".mkv", ".mov", ".m4v", ".avi"];
  const safeExt = allowedExts.includes(ext) ? ext : ".mp4";
  const savedName = `anime_${id}_s${seasonNum}_ep_${epNumber}_${Date.now()}${safeExt}`;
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

    const result = await mutateAnimeDb((db) => {
      const index = db.animeList.findIndex((item) => Number(item.id) === id);
      if (index === -1) {
        return { db, value: null };
      }

      const currentAnime = db.animeList[index];
      const currentEpisodes = Array.isArray(currentAnime.episodes)
        ? currentAnime.episodes.map((ep) => ({
            ...ep,
            number: Number(ep.number),
            season: clampSeason(ep.season ?? 1),
          }))
        : [];

      const existingEp = currentEpisodes.find(
        (ep) => ep.season === seasonNum && Number(ep.number) === epNumber
      );

      const nextEpisodes = [
        ...currentEpisodes.filter(
          (ep) => !(ep.season === seasonNum && Number(ep.number) === epNumber)
        ),
        {
          number: epNumber,
          season: seasonNum,
          title: existingEp?.title || `Серия ${epNumber}`,
          videoUrl: fileUrl,
          poster:
            existingEp?.poster && String(existingEp.poster).trim().length > 0
              ? String(existingEp.poster).trim()
              : "",
        },
      ].sort((a, b) => {
        if (a.season !== b.season) return a.season - b.season;
        return Number(a.number) - Number(b.number);
      });

      const updatedAnime = {
        ...currentAnime,
        episodes: nextEpisodes,
      };

      db.animeList[index] = updatedAnime;
      return { db, value: updatedAnime };
    });

    if (!result) {
      return res.status(404).json({ error: "Слот не найден" });
    }

    return res.json({
      fileUrl,
      anime: result,
    });
  } catch (err) {
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.error(`[R2] Ошибка загрузки / сохранения (${elapsedSec} сек):`, err);
    return res.status(502).json({
      error:
        "Видео загружено или прервано, но не удалось надёжно сохранить базу в R2",
    });
  }
});

app.delete("/api/anime/:id/episode/:epNumber", async (req, res) => {
  const id = Number(req.params.id);
  const epNumber = Number(req.params.epNumber);
  const rawSeason = req.query?.season ?? req.body?.season;
  const hasSeason = rawSeason !== undefined;
  const seasonNum = clampSeason(rawSeason ?? 1);

  if (!checkAdmin(req, req.body?.adminPassword)) {
    return res.status(401).json({ error: "Неверный пароль админа" });
  }

  try {
    const result = await mutateAnimeDb((db) => {
      const index = db.animeList.findIndex((item) => Number(item.id) === id);
      if (index === -1) {
        return { db, value: null };
      }

      const currentEpisodes = Array.isArray(db.animeList[index].episodes)
        ? db.animeList[index].episodes
        : [];

      const updatedAnime = {
        ...db.animeList[index],
        episodes: currentEpisodes.filter((ep) => {
          const sameEp = Number(ep.number) === epNumber;
          if (!sameEp) return true;
          if (!hasSeason) return false;
          return clampSeason(ep.season ?? 1) !== seasonNum;
        }),
      };

      db.animeList[index] = updatedAnime;
      return { db, value: updatedAnime };
    });

    if (!result) {
      return res.status(404).json({ error: "Слот не найден" });
    }
    return res.json(result);
  } catch (err) {
    console.error("[R2 DB] Ошибка удаления серии:", err?.message || err);
    return res.status(502).json({ error: "Не удалось удалить серию в R2" });
  }
});

resetAuthStateOnStartup();

initDatabases()
  .catch((err) => {
    console.error("[R2 DB] Ошибка инициализации:", err?.message || err);
  })
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`Backend running on http://localhost:${PORT}`);
    });
  });
