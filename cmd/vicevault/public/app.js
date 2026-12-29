(() => {
  // migration.tsx
  function Migration({ api: api2, t, lib, targets, busy, refresh }) {
    const [path, select] = React.useState("");
    const [plan2, show] = React.useState(null);
    const [pending, wait] = React.useState(false);
    const [error, fail] = React.useState("");
    const [done, finish] = React.useState("");
    async function compare(target, apply = false) {
      if (apply && !confirm(t("Aggiornare il catalogo? I file mancanti resteranno registrati ma non disponibili.", "Update the catalog? Missing files will remain listed as unavailable.") + "\n" + lib.path + " \u2192 " + target)) return;
      select(target);
      finish("");
      fail("");
      wait(true);
      try {
        const result = await api2(apply ? "migrate" : "migrationPreview", { id: lib.id, path: target, revision: apply ? plan2.Revision : "" });
        if (apply) {
          show(null);
          finish(target);
          refresh();
        } else show(result);
      } catch (e) {
        show(null);
        fail(e.message === "409" ? t("Catalogo occupato, destinazione gi\xE0 registrata o confronto scaduto. Ripeti il confronto.", "Catalog busy, destination already registered or comparison expired. Compare again.") : t("Verifica che la cartella sia autorizzata, collegata e leggibile.", "Check that the folder is authorized, connected and readable."));
        refresh();
      } finally {
        wait(false);
      }
    }
    return /* @__PURE__ */ React.createElement(React.Fragment, null, done && /* @__PURE__ */ React.createElement("p", { role: "status" }, t("Migrazione completata", "Migration complete"), " \xB7 ", done), /* @__PURE__ */ React.createElement("details", { className: "migration" }, /* @__PURE__ */ React.createElement("summary", null, t("Migra libreria", "Migrate library")), /* @__PURE__ */ React.createElement("p", null, t("Copia prima i file mantenendo le sottocartelle. ViceVault aggiorna solo il catalogo. Confronta una cartella autorizzata senza aggiungerla come nuova libreria.", "Copy the files first, keeping subfolders intact. ViceVault only updates the catalog. Compare an authorized folder without adding it as a new library.")), !targets.length && /* @__PURE__ */ React.createElement("p", null, t("Riavvia indicando la nuova cartella, ad esempio", "Restart with the new folder, for example"), " ", /* @__PURE__ */ React.createElement("code", null, './start.sh "/mnt/disco2/video"')), targets.map((target) => /* @__PURE__ */ React.createElement("div", { className: "line", key: target }, /* @__PURE__ */ React.createElement("b", null, target), /* @__PURE__ */ React.createElement("button", { disabled: pending || busy, onClick: () => compare(target) }, t("Confronta", "Compare")))), pending ? /* @__PURE__ */ React.createElement("p", { role: "status" }, t("Verifica in corso\u2026", "Checking\u2026"), " ", path) : error ? /* @__PURE__ */ React.createElement("p", { role: "alert" }, error) : plan2 && targets.includes(path) && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h4", null, lib.path, " \u2192 ", path), /* @__PURE__ */ React.createElement("p", null, plan2.Matched, " ", t("riconosciuti per percorso relativo e dimensione. Il contenuto non viene verificato.", "matched by relative path and size. Contents are not verified.")), [[t("Mancanti", "Missing"), plan2.Missing], [t("Nuovi", "New"), plan2.Added], [t("Dubbi \xB7 dimensione diversa", "Conflicts \xB7 different size"), plan2.Conflicts]].map(([label, files]) => /* @__PURE__ */ React.createElement("details", { key: label }, /* @__PURE__ */ React.createElement("summary", null, label, " (", files.length, ")"), !!files.length && /* @__PURE__ */ React.createElement("ul", null, files.map((file) => /* @__PURE__ */ React.createElement("li", { key: file }, file))))), !plan2.Matched || plan2.Conflicts.length > 0 ? /* @__PURE__ */ React.createElement("p", null, t("Serve almeno una corrispondenza e nessun file dubbio. Controlla la copia e ripeti il confronto.", "At least one match and no conflicts are required. Check the copy and compare again.")) : /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: busy, onClick: () => compare(path, true) }, t("Conferma migrazione", "Confirm migration")), /* @__PURE__ */ React.createElement("button", { onClick: () => show(null) }, t("Annulla", "Cancel")))));
  }

  // compatibility.ts
  function probe(video, item, signal, timeout = 12e3) {
    if (signal.aborted) return Promise.resolve("cancelled");
    if (item.bytes === "0") return Promise.resolve("empty");
    return new Promise((resolve) => {
      const timer2 = setTimeout(() => finish("timeout"), timeout);
      const cancel2 = () => finish("cancelled");
      function finish(reason) {
        clearTimeout(timer2);
        signal.removeEventListener("abort", cancel2);
        video.onloadeddata = video.onerror = null;
        video.removeAttribute("src");
        video.load();
        resolve(reason);
      }
      signal.addEventListener("abort", cancel2);
      video.onloadeddata = () => finish(video.videoWidth && video.videoHeight ? "" : "noVideo");
      video.onerror = () => finish(video.error?.code === 3 ? "decode" : video.error?.code === 4 ? "source" : "read");
      video.muted = true;
      video.preload = "auto";
      video.src = "/api/source?id=" + item.id;
    });
  }
  async function scanVideos(api2, signal, check, report) {
    for (let page = 0; !signal.aborted; page++) {
      const rows = await api2("list", { view: "videos", page });
      for (const item of rows.slice(0, 36)) {
        if (signal.aborted) return;
        const reason = await check(item, signal);
        if (signal.aborted) return;
        report(item, reason);
      }
      if (rows.length <= 36) return;
    }
  }

  // compatibilityPanel.tsx
  function CompatibilityPanel({ api: api2, t, libs, busy }) {
    const [status, setStatus] = React.useState("idle");
    const [count, setCount] = React.useState(0);
    const [issues, setIssues] = React.useState([]);
    const active2 = React.useRef(null);
    React.useEffect(() => () => active2.current?.abort(), []);
    const labels = {
      empty: t("File vuoto", "Empty file"),
      noVideo: t("Nessuna immagine video", "No video image"),
      decode: t("Errore di decodifica", "Decoding error"),
      source: t("Formato non supportato o sorgente non disponibile", "Unsupported format or unavailable source"),
      read: t("Errore di lettura", "Read error"),
      timeout: t("Tempo scaduto, da riprovare", "Timed out, retry later")
    };
    async function start() {
      const controller = new AbortController();
      active2.current = controller;
      setStatus("running");
      setCount(0);
      setIssues([]);
      try {
        await scanVideos(api2, controller.signal, (item, signal) => probe(document.createElement("video"), item, signal), (item, reason) => {
          setCount((n) => n + 1);
          if (reason) setIssues((list) => [...list, { ...item, reason }]);
        });
        if (!controller.signal.aborted) setStatus("done");
      } catch {
        if (!controller.signal.aborted) setStatus("failed");
      }
    }
    return /* @__PURE__ */ React.createElement("section", { className: "box" }, /* @__PURE__ */ React.createElement("h3", null, t("Compatibilit\xE0 video", "Video compatibility")), /* @__PURE__ */ React.createElement("p", null, t("Verifica il primo fotogramma dei video disponibili in questo browser. Resta in Librerie per conservare i risultati.", "Check the first frame of available videos in this browser. Stay in Libraries to keep results.")), status === "running" ? /* @__PURE__ */ React.createElement("button", { onClick: () => {
      active2.current.abort();
      setStatus("stopped");
    } }, t("Interrompi", "Stop")) : /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: busy || !libs.length, onClick: start }, t("Verifica video", "Check videos")), status !== "idle" && /* @__PURE__ */ React.createElement("p", { role: "status" }, { running: t("Verifica in corso", "Checking"), done: t("Completata", "Completed"), stopped: t("Interrotta", "Stopped"), failed: t("Errore di catalogo, risultati parziali", "Catalog error, partial results") }[status], " \xB7 ", count, " ", t("verificati", "checked"), " \xB7 ", issues.length, " ", t("con problemi", "with issues")), issues.map((item) => /* @__PURE__ */ React.createElement("div", { className: "line", key: item.id }, /* @__PURE__ */ React.createElement("span", { style: { overflowWrap: "anywhere" } }, /* @__PURE__ */ React.createElement("b", null, item.name), /* @__PURE__ */ React.createElement("br", null), libs.find((l) => l.id === item.library)?.path, " \xB7 ", item.subject, " #", item.id), /* @__PURE__ */ React.createElement("span", null, labels[item.reason]))));
  }

  // localMedia.ts
  function photos(files, recursive) {
    return files.filter((file) => (recursive || (file.webkitRelativePath || "").split("/").length <= 2) && (/^image\/(jpeg|png|webp|avif|bmp|gif|heic|heif)$/i.test(file.type) || /\.(jpe?g|jfif|png|webp|avif|bmp|gif|heic|heif)$/i.test(file.name)));
  }
  function localSelection(files, images, name) {
    const urls = /* @__PURE__ */ new Map();
    function candidate(file) {
      return { name: file.name, get id() {
        if (!urls.has(file)) urls.set(file, URL.createObjectURL(file) + (images ? "#photo" : ""));
        return urls.get(file);
      } };
    }
    let bag = [];
    function* choices(previous) {
      const tried = /* @__PURE__ */ new Set();
      while (tried.size < files.length) {
        if (!bag.length) bag = files.slice();
        let i = Math.floor(Math.random() * bag.length);
        if (bag.length > 1 && urls.get(bag[i]) === previous) i = (i + 1) % bag.length;
        const file = bag[i];
        bag[i] = bag[bag.length - 1];
        bag.pop();
        if (tried.has(file)) continue;
        tried.add(file);
        yield candidate(file);
      }
    }
    return { name, choices, video: images ? null : () => candidate(files[0]).id, close() {
      for (const url of urls.values()) URL.revokeObjectURL(url.split("#")[0]);
      urls.clear();
    } };
  }
  var isPhoto = (id) => typeof id === "string" && id.startsWith("blob:") && id.endsWith("#photo");
  var decoded = /* @__PURE__ */ new WeakMap();
  function poseMedia(video) {
    const image = decoded.get(video);
    return image ? { frame: image, width: image.naturalWidth, height: image.naturalHeight } : { frame: video, width: video.videoWidth, height: video.videoHeight };
  }
  async function loadPhoto(video, url, signal) {
    const image = new Image();
    const cancel2 = () => image.removeAttribute("src");
    signal.addEventListener("abort", cancel2);
    try {
      image.src = url;
      await image.decode();
      signal.throwIfAborted();
      decoded.set(video, image);
      video.poster = url;
    } finally {
      signal.removeEventListener("abort", cancel2);
    }
  }

  // frames.ts
  var limit = 120;
  function seconds(value) {
    const parts = value.trim().split(":");
    if (parts.length > 3 || parts.some((s, i) => !/^\d+$/.test(s) || i > 0 && +s >= 60)) return NaN;
    return parts.reduce((total, x) => total * 60 + Number(x), 0);
  }
  function plan(mode, duration2, from, to, count, step, manual) {
    if (!Number.isFinite(duration2) || duration2 <= 0) return [];
    if (mode === "manual") {
      const times = manual.split(/[,;\n]/).map(seconds);
      return times.length <= limit && times.every((x) => x >= 0 && x < duration2) ? times : [];
    }
    const a = seconds(from), b = to.trim() ? seconds(to) : duration2;
    if (!(a >= 0 && a < b && b <= duration2)) return [];
    if (mode === "interval") {
      if (!Number.isInteger(step) || step < 1) return [];
      count = Math.ceil((b - a) / step);
    }
    if (!Number.isInteger(count) || count < 1 || count > limit) return [];
    return Array.from({ length: count }, (_, i) => mode === "interval" ? a + i * step : a + (i + Math.random()) * (b - a) / count);
  }
  var crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let bit = 0; bit < 8; bit++) i = i >>> 1 ^ (i & 1 ? 3988292384 : 0);
    return i;
  });
  async function archive(files, signal) {
    const data = [], directory = [];
    let offset = 0, size2 = 0;
    for (const { blob, name } of files) {
      signal.throwIfAborted();
      let crc = -1;
      for (const byte of new Uint8Array(await blob.arrayBuffer())) crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8;
      const label = new TextEncoder().encode(name);
      const local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
      local.setUint32(0, 67324752, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 33, true);
      local.setUint32(14, ~crc, true);
      local.setUint32(18, blob.size, true);
      local.setUint32(22, blob.size, true);
      local.setUint16(26, label.length, true);
      entry.setUint32(0, 33639248, true);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
      entry.setUint32(42, offset, true);
      data.push(local, label, blob);
      directory.push(entry, label);
      offset += 30 + label.length + blob.size;
      size2 += 46 + label.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 101010256, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size2, true);
    end.setUint32(16, offset, true);
    return new Blob([...data, ...directory, end], { type: "application/zip" });
  }
  function waitVideo(video, event, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const finish = () => {
        clearTimeout(timer2);
        video.removeEventListener(event, ok);
        video.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      };
      const ok = () => {
        finish();
        resolve();
      };
      const fail = () => {
        finish();
        reject(new Error(event));
      };
      const timer2 = setTimeout(fail, 2e4);
      video.addEventListener(event, ok);
      video.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
    });
  }
  function surface(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    return ctx;
  }
  function jpeg(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob((blob) => {
      canvas.width = 0;
      if (blob) resolve(blob);
      else reject(new Error("JPEG"));
    }, "image/jpeg", 0.97));
  }
  async function checkExport() {
    const ctx = surface(128, 64);
    const colors = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"];
    colors.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(i * 32, 0, 32, 64);
    });
    const blob = await jpeg(ctx.canvas);
    const pixels = await sample(blob, 128, 64);
    return colors.every((_, i) => {
      const offset = 4 * (32 * 128 + i * 32 + 16);
      return [0, 1, 2].every((c) => Math.abs(pixels[offset + c] - (c === i || i === 3 ? 255 : 0)) < 45);
    });
  }
  async function sample(blob, width, height) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const check = surface(width, height);
      check.drawImage(img, 0, 0, width, height);
      return check.getImageData(0, 0, width, height).data;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function striped(pixels, width, height) {
    let horizontal = 0, vertical = 0;
    for (let y = 1; y < height; y++) for (let x = 1; x < width; x++) {
      const offset = 4 * (y * width + x);
      for (let c = offset; c < offset + 3; c++) {
        horizontal += Math.abs(pixels[c] - pixels[c - 4]);
        vertical += Math.abs(pixels[c] - pixels[c - width * 4]);
      }
    }
    return horizontal > 12 * 3 * (width - 1) * (height - 1) && vertical * 12 < horizontal;
  }
  async function snapshot(video, direct = false) {
    const media = poseMedia(video);
    const scale = Math.min(1, 4096 / Math.max(media.width, media.height));
    const width = Math.max(1, Math.round(media.width * scale));
    const height = Math.max(1, Math.round(media.height * scale));
    const ctx = surface(width, height);
    let frame;
    if (!direct && typeof createImageBitmap === "function") {
      try {
        frame = await createImageBitmap(media.frame);
      } catch {
      }
    }
    try {
      ctx.drawImage(frame || media.frame, 0, 0, width, height);
    } finally {
      frame?.close();
    }
    const blob = await jpeg(ctx.canvas);
    if (striped(await sample(blob, 96, 48), 96, 48)) {
      if (frame && video.paused) return snapshot(video, true);
      throw new Error("stripes");
    }
    return blob;
  }
  function detail(pixels, w, h) {
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) {
      gray[i] = 77 * pixels[i * 4] + 150 * pixels[i * 4 + 1] + 29 * pixels[i * 4 + 2] >> 8;
    }
    let sum = 0;
    const dx = Math.ceil(w * 0.08), dy = Math.ceil(h * 0.12);
    for (let y = dy; y < h - dy; y++) for (let x = dx; x < w - dx; x++) {
      const i = y * w + x;
      sum += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]);
    }
    return sum / Math.max(1, (w - 2 * dx) * (h - 2 * dy));
  }
  function candidates(time, start, end) {
    return [time, ...[time - 0.15, time + 0.15].filter((t) => t >= start && t < end)];
  }
  function burstTimes(center2, duration2) {
    if (!Number.isFinite(center2) || !Number.isFinite(duration2) || duration2 <= 0 || center2 < 0 || center2 > duration2) return [];
    const at = center2 === duration2 ? Math.max(0, duration2 - 1e-3) : center2;
    const times = [];
    for (let offset = -5; offset <= 5; offset++) {
      const time = at + offset / 10;
      if (time >= 0 && time < duration2) times.push(time);
    }
    return times;
  }
  function rankBurst(frames, center2) {
    const ranked = [...frames].sort((a, b) => b.score - a.score || Math.abs(a.time - center2) - Math.abs(b.time - center2));
    const picks = ranked.slice(0, 3);
    return frames.map((frame) => {
      const rank = picks.indexOf(frame) + 1;
      return { ...frame, rank, selected: rank > 0 };
    });
  }
  function measureDetail(video) {
    const ratio = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * ratio)), h = Math.max(1, Math.round(video.videoHeight * ratio));
    const ctx = surface(w, h);
    return () => {
      ctx.drawImage(video, 0, 0, w, h);
      return detail(ctx.getImageData(0, 0, w, h).data, w, h);
    };
  }
  async function seekShot(video, times, signal) {
    async function seek(time) {
      signal.throwIfAborted();
      if (video.currentTime !== time) {
        video.currentTime = time;
        await waitVideo(video, "seeked", signal);
      }
      if (video.readyState < 2 || !video.videoWidth) throw new Error("frame");
    }
    let best = times[0];
    if (times.length > 1) {
      const measure = measureDetail(video);
      let score = -1;
      for (const time of times) {
        await seek(time);
        const value = measure();
        if (value > score) {
          best = time;
          score = value;
        }
      }
    }
    await seek(best);
    return best;
  }
  async function thumbnail(video, maxWidth = 480, maxHeight = 360) {
    const media = poseMedia(video);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, maxWidth / media.width, maxHeight / media.height);
    canvas.width = Math.max(1, Math.round(media.width * scale));
    canvas.height = Math.max(1, Math.round(media.height * scale));
    canvas.getContext("2d").drawImage(media.frame, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("JPEG")),
      "image/jpeg",
      0.82
    ));
  }
  async function loadPose(video, sources, signal, at, pick) {
    for (const source of sources) {
      signal.throwIfAborted();
      try {
        if (isPhoto(source.id)) {
          await loadPhoto(video, source.id, signal);
          return source;
        }
        const url = String(source.id).startsWith("blob:") ? source.id : "/api/source?id=" + source.id;
        if (video.getAttribute("src") !== url || video.error || video.readyState < 2 || video.seeking) {
          const ready = waitVideo(video, "loadedmetadata", signal);
          video.src = url;
          await ready;
        }
        if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) continue;
        const time = at ?? pick?.(video.duration, source) ?? Math.random() * Math.max(0, video.duration - 0.05);
        if (time < 0 || time >= video.duration) continue;
        if (time !== video.currentTime) {
          video.currentTime = time;
          await waitVideo(video, "seeked", signal);
        }
        if (video.readyState < 2) await waitVideo(video, "loadeddata", signal);
        if (video.readyState >= 2) return source;
      } catch {
        signal.throwIfAborted();
      }
    }
    throw new Error("No playable video");
  }
  function poseQueue(videos, sources, show, status, maxPoses = Infinity, approved = null) {
    let presented = 0, active2 = -1, previous = "", pending = null, waiting2 = false, closed = false;
    function prepare() {
      const slot = active2 === 0 ? 1 : 0;
      const controller = new AbortController();
      const task = { slot, controller, result: null, failed: false };
      pending = task;
      async function load() {
        try {
          const fixed = approved?.[presented];
          const choices = approved ? [fixed] : await sources(previous);
          controller.signal.throwIfAborted();
          task.result = await loadPose(videos[slot], choices, controller.signal, fixed?.time);
        } catch {
          if (controller.signal.aborted) return;
          task.failed = true;
        }
        if (waiting2 && pending === task) present();
      }
      load();
    }
    function present() {
      const task = pending;
      pending = null;
      waiting2 = false;
      if (task.failed) {
        status("error");
        return;
      }
      active2 = task.slot;
      previous = task.result.id;
      presented++;
      show(active2, task.result);
      if (!closed && presented < maxPoses) prepare();
    }
    function next() {
      if (closed || presented >= maxPoses) return;
      if (waiting2) {
        pending.controller.abort();
        pending = null;
      }
      if (!pending) prepare();
      if (pending.result || pending.failed) present();
      else {
        waiting2 = true;
        status("loading");
      }
    }
    function close() {
      closed = true;
      pending?.controller.abort();
      pending = null;
      for (const video of videos) {
        video.removeAttribute("src");
        video.load();
      }
    }
    return { next, close };
  }
  async function* exploreFrames(video, sources, signal) {
    const queue = [...sources];
    for (let i = 0; i < 8; i++) {
      const source = await loadPose(video, queue, signal);
      signal.throwIfAborted();
      yield { source, time: video.currentTime };
      queue.splice(0, queue.indexOf(source) + 1);
      queue.push(source);
    }
  }
  function reviewPose(video, pose, status) {
    const controller = new AbortController();
    const report = (state) => {
      if (!controller.signal.aborted) status(state);
    };
    loadPose(video, [pose], controller.signal, pose.time).then(
      () => report("ready"),
      () => report("error")
    );
    return () => {
      controller.abort();
      video.removeAttribute("src");
      video.load();
    };
  }

  // subjectProfile.tsx
  async function jpeg2(file, max) {
    const image = await createImageBitmap(file);
    try {
      if (file.type === "image/jpeg" && file.size <= 8 * 1024 * 1024 && Math.max(image.width, image.height) <= max) return file;
      if (!await checkExport()) throw new Error("canvas");
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      context.fillStyle = "#16141b";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) => canvas.toBlob(
        (blob) => blob ? resolve(blob) : reject(new Error()),
        "image/jpeg",
        0.91
      ));
    } finally {
      image.close();
    }
  }
  function SubjectProfile({ id, name, t }) {
    const [revision, update] = React.useState({ cover: 0, banner: 0 });
    const [busy, saving] = React.useState(false), [message, report] = React.useState("");
    const url = (kind) => "/api/cover?id=" + id + "&kind=" + kind;
    async function upload(kind, file) {
      if (!file) return;
      saving(true);
      report(t("Salvataggio\u2026", "Saving\u2026"));
      try {
        const body = await jpeg2(file, kind === "cover" ? 1200 : 2560);
        const result = await fetch(url(kind), { method: "POST", headers: { "X-Vault": "1", "Content-Type": "image/jpeg" }, body });
        if (result.status === 404) return report(t("Verifica che il disco e la cartella del soggetto siano disponibili.", "Check that the drive and subject folder are available."));
        if (!result.ok) throw Error();
        update((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));
        report(kind + ".jpg " + t("salvato nella cartella del soggetto", "saved in the subject folder"));
      } catch (e) {
        report(e.message === "canvas" ? t("Consenti l\u2019estrazione canvas nel browser oppure scegli un JPEG pi\xF9 piccolo.", "Allow canvas extraction or choose a smaller JPEG.") : t("Salvataggio non riuscito. Verifica il formato, i permessi e lo spazio su disco.", "Could not save. Check the image format, permissions and disk space."));
      } finally {
        saving(false);
      }
    }
    function photo(kind) {
      const src = url(kind) + "&v=" + revision[kind];
      return /* @__PURE__ */ React.createElement("img", { key: src, src, alt: "", onError: (e) => e.currentTarget.hidden = true });
    }
    return /* @__PURE__ */ React.createElement("section", { className: "subject-profile" }, photo("banner"), /* @__PURE__ */ React.createElement("div", { className: "subject-portrait" }, photo("cover"), /* @__PURE__ */ React.createElement("span", null, Array.from(name)[0])), /* @__PURE__ */ React.createElement("div", { className: "subject-info" }, /* @__PURE__ */ React.createElement("h2", null, name), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, ["cover", "banner"].map((kind) => /* @__PURE__ */ React.createElement("label", { key: kind }, kind === "cover" ? t("Carica foto", "Upload photo") : t("Carica banner", "Upload banner"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "file",
        disabled: busy,
        accept: "image/jpeg,image/png,image/webp,image/avif",
        onChange: (e) => {
          const file = e.target.files[0];
          e.target.value = "";
          upload(kind, file);
        }
      }
    ))), /* @__PURE__ */ React.createElement("small", { role: "status" }, message))));
  }

  // cardPreview.tsx
  var cache = /* @__PURE__ */ new Map();
  var waiting = /* @__PURE__ */ new Set();
  var active = null;
  var timer;
  function schedule() {
    if (active || timer || !waiting.size) return;
    timer = setTimeout(async () => {
      timer = void 0;
      if (document.hidden) return;
      const job = Array.from(waiting).find((j) => j.hover) || waiting.values().next().value;
      if (!job) return;
      waiting.delete(job);
      active = job;
      const video = document.createElement("video");
      video.muted = true;
      video.preload = "metadata";
      const { signal } = job.controller = new AbortController();
      const timeout = setTimeout(() => job.controller?.abort(), 8e3);
      try {
        const index = job.frames.length;
        await loadPose(video, [job], signal, void 0, (d) => d * (0.05 + 0.9 * ((job.start + index / 4) % 1)));
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 384 / video.videoWidth, 240 / video.videoHeight);
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.75));
        if (blob && !signal.aborted) {
          job.frames.push(blob);
          cache.delete(job.key);
          cache.set(job.key, job.frames);
          if (cache.size > 108) cache.delete(cache.keys().next().value);
          job.show(job.frames.slice());
          if (job.hover && job.frames.length < 4) waiting.add(job);
        }
      } catch {
      } finally {
        clearTimeout(timeout);
        video.removeAttribute("src");
        video.load();
        active = null;
        schedule();
      }
    }, 120);
  }
  function cancel(job) {
    waiting.delete(job);
    if (active === job) job.controller?.abort();
  }
  function CardPreview({ id, cacheKey, paused }) {
    const ref = React.useRef(null);
    const [frames, show] = React.useState(() => cache.get(cacheKey) || []);
    const [hover, setHover] = React.useState(false);
    const [index, select] = React.useState(0);
    React.useEffect(() => {
      if (paused) {
        setHover(false);
        select(0);
        return;
      }
      const button = ref.current.closest("button");
      const job = { id, key: cacheKey, frames: frames.slice(), start: Math.random(), hover: false, show };
      let near = false, delay;
      function update() {
        if (document.hidden || !near || job.frames.length >= (job.hover ? 4 : 1)) cancel(job);
        else if (active !== job) {
          waiting.add(job);
          schedule();
        }
      }
      function enter() {
        delay = setTimeout(() => {
          job.hover = true;
          setHover(true);
          update();
        }, 300);
      }
      function leave() {
        clearTimeout(delay);
        job.hover = false;
        setHover(false);
        select(0);
        update();
      }
      const observer = new IntersectionObserver(([entry]) => {
        near = entry.isIntersecting;
        update();
      }, { rootMargin: "240px" });
      observer.observe(button);
      button.addEventListener("mouseenter", enter);
      button.addEventListener("mouseleave", leave);
      document.addEventListener("visibilitychange", update);
      return () => {
        observer.disconnect();
        button.removeEventListener("mouseenter", enter);
        button.removeEventListener("mouseleave", leave);
        document.removeEventListener("visibilitychange", update);
        clearTimeout(delay);
        cancel(job);
      };
    }, [paused]);
    React.useEffect(() => {
      if (!hover || frames.length < 2) return;
      const interval = setInterval(() => select((i) => (i + 1) % frames.length), 950);
      return () => clearInterval(interval);
    }, [hover, frames.length]);
    const frame = frames[hover ? index : 0];
    React.useEffect(() => {
      if (!frame) return;
      const url = URL.createObjectURL(frame);
      ref.current.src = url;
      return () => URL.revokeObjectURL(url);
    }, [frame]);
    return /* @__PURE__ */ React.createElement("img", { ref, alt: "", hidden: !frame, decoding: "async" });
  }

  // history.ts
  function trackPlayback(video, save) {
    let playing = false, last = 0, dirty = false;
    function start() {
      playing = true;
      dirty = true;
      last = performance.now();
    }
    function write(final) {
      if (!dirty || video.seeking || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const duration2 = Math.round(video.duration * 1e3);
      if (!duration2) return;
      const ms = video.ended ? duration2 : Math.min(duration2, Math.max(0, Math.round(video.currentTime * 1e3)));
      dirty = false;
      save({ ms, duration: duration2 }, final);
    }
    function update() {
      if (!playing || video.seeking) return;
      dirty = true;
      const now = performance.now();
      if (now - last >= 1e4) {
        last = now;
        write(false);
      }
    }
    function finish() {
      if (!playing) return;
      playing = false;
      dirty = true;
      write(true);
    }
    function flush() {
      if (playing) write(true);
    }
    const events = { playing: start, timeupdate: update, pause: finish, ended: finish };
    for (const [event, callback] of Object.entries(events)) video.addEventListener(event, callback);
    window.addEventListener("pagehide", flush);
    if (!video.paused && video.readyState >= 3) start();
    return () => {
      finish();
      for (const [event, callback] of Object.entries(events)) video.removeEventListener(event, callback);
      window.removeEventListener("pagehide", flush);
    };
  }

  // discover.tsx
  var { useState: S, useEffect: E } = React;
  var History = React.createContext(null);
  function usePlayback(player, id, api2, automatic) {
    const history = React.useContext(History);
    React.useLayoutEffect(() => {
      if (automatic || !id || history?.enabled !== "1") return;
      let pending = Promise.resolve();
      return trackPlayback(player.current, (point, final) => {
        pending = pending.then(() => api2("progress", { id, revision: history.revision, ...point })).then((saved) => {
          if (saved && final) window.dispatchEvent(new Event("playback-saved"));
        }).catch(() => window.dispatchEvent(new Event("playback-error")));
      });
    }, [id, automatic, history?.enabled, history?.revision]);
  }
  function HistorySettings({ history, t, act }) {
    if (!history) return null;
    const enabled = history.enabled === "1";
    return /* @__PURE__ */ React.createElement("section", { className: "box" }, /* @__PURE__ */ React.createElement("h3", null, t("Cronologia di visione", "Viewing history")), /* @__PURE__ */ React.createElement("p", null, t("Il catalogo conserva sul PC l\u2019ultima posizione, la durata e la data per ogni video. Chi usa questo catalogo pu\xF2 vederle. Disattivando la cronologia nascondi le sezioni personali e interrompi i salvataggi.", "The catalog stores the last position, duration and date for each video on this PC. Anyone using this catalog can see them. Turning history off hides personalized sections and stops recording.")), /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: enabled, onChange: () => act("history", { enabled: !enabled }) }), " ", t("Registra le visualizzazioni", "Record playback")), /* @__PURE__ */ React.createElement("button", { onClick: () => {
      if (confirm(t("Cancellare tutta la cronologia del catalogo? Momenti e preferiti resteranno salvati.", "Clear viewing history for the entire catalog? Saved moments and favorites will remain."))) act("clearHistory");
    } }, t("Cancella cronologia", "Clear history"))));
  }
  function Discover({ api: api2, t, open, go, history, rev, busy, timestamp: timestamp2, Cover }) {
    const [data, set] = S(null), [round, shuffle] = S(0), [failed, fail] = S(false);
    const enabled = history?.enabled === "1";
    E(() => {
      if (busy || !history) return;
      let alive = true, seq = 0, timer2;
      async function load(keep = false) {
        const request = ++seq;
        try {
          const result = await api2("discover");
          if (!alive || seq !== request) return;
          fail(false);
          set((old) => keep && old ? { ...result, random: old.random } : result);
        } catch {
          if (alive && seq === request) fail(true);
        }
      }
      function daily() {
        load();
        const midnight = /* @__PURE__ */ new Date();
        midnight.setHours(24, 0, 0, 0);
        timer2 = setTimeout(daily, midnight.getTime() - Date.now() + 100);
      }
      daily();
      const changed = () => load(true);
      window.addEventListener("playback-saved", changed);
      return () => {
        alive = false;
        clearTimeout(timer2);
        window.removeEventListener("playback-saved", changed);
      };
    }, [rev, round, busy, history?.revision]);
    const retry = () => shuffle((n) => n + 1);
    if (failed) return /* @__PURE__ */ React.createElement("button", { onClick: retry }, t("Suggerimenti non disponibili. Riprova", "Suggestions unavailable. Retry"));
    if (!data?.random?.length) return null;
    const subject = data.subject;
    function shelf(key, title) {
      const rows = data[key] || [];
      if (!rows.length) return null;
      const resume = key === "resume";
      return /* @__PURE__ */ React.createElement("section", { className: "shelf" }, /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("h2", null, title), key === "random" && /* @__PURE__ */ React.createElement("button", { onClick: retry }, "\u21BB ", t("Rimescola", "Shuffle"))), /* @__PURE__ */ React.createElement("div", { className: "shelf-list" }, rows.map((r, i) => /* @__PURE__ */ React.createElement("button", { key: r.id, title: r.name, onClick: () => open({ ...r, time: resume ? +r.ms / 1e3 : 0 }) }, /* @__PURE__ */ React.createElement("span", { className: "cover c" + i % 4 }, "\u25B6"), /* @__PURE__ */ React.createElement("b", null, r.name), resume ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("progress", { max: +r.duration, value: +r.ms }), /* @__PURE__ */ React.createElement("span", null, timestamp2(+r.ms / 1e3), " / ", timestamp2(+r.duration / 1e3))) : /* @__PURE__ */ React.createElement("span", null, r.watched ? new Date(+r.watched * 1e3).toLocaleDateString(t("it", "en")) : r.subject)))));
    }
    return /* @__PURE__ */ React.createElement(React.Fragment, null, enabled && shelf("resume", t("Continua a guardare", "Continue watching")), subject && /* @__PURE__ */ React.createElement("button", { className: "subject-day", onClick: () => go("videos", { subject: subject.subject, library: subject.library, cover: subject.cover }) }, /* @__PURE__ */ React.createElement(Cover, { key: subject.cover, id: subject.cover }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("small", null, t("Soggetto del giorno", "Subject of the day")), /* @__PURE__ */ React.createElement("b", null, subject.subject), subject.total, " video")), shelf("random", t("Dieci video casuali", "Ten random videos")), enabled && shelf("unseen", t("Mai guardati", "Never watched")), enabled && shelf("forgotten", t("Dimenticati da tempo", "Long forgotten")), enabled && shelf("favorites", t("Preferiti che non guardi da mesi", "Favorites you haven\u2019t watched in months")), /* @__PURE__ */ React.createElement("div", { className: "line history-note" }, /* @__PURE__ */ React.createElement("span", null, enabled ? t("Cronologia attiva per questo catalogo.", "History is on for this catalog.") : t("Attiva la cronologia per riprendere i video e scoprire quelli mai guardati.", "Enable history to resume videos and discover unwatched ones.")), /* @__PURE__ */ React.createElement("button", { onClick: () => go("libraries") }, t("Gestisci cronologia", "Manage history"), " \u2192")));
  }

  // wallPlayback.ts
  function wallLoader(sources) {
    let active2 = 0;
    const pending = [];
    const rejected = /* @__PURE__ */ new Set();
    const assigned = /* @__PURE__ */ new Map();
    function pump() {
      while (active2 < 2 && pending.length) {
        const job = pending.shift();
        if (job.signal.aborted) continue;
        active2++;
        run(job).finally(() => {
          active2--;
          pump();
        });
      }
    }
    async function run({ video, index, signal, show }) {
      const start = index % sources.length;
      const candidates2 = sources.slice(start).concat(sources.slice(0, start));
      assigned.delete(video);
      while (!signal.aborted) {
        const viable = candidates2.filter((source2) => !rejected.has(source2.id));
        if (!viable.length) break;
        const used = new Set(assigned.values());
        const source = viable.find((candidate) => !used.has(candidate.id)) || viable[0];
        assigned.set(video, source.id);
        try {
          await loadPose(video, [source], signal);
        } catch {
          if (signal.aborted) return;
          assigned.delete(video);
          rejected.add(source.id);
          continue;
        }
        if (!signal.aborted) show(source);
        return;
      }
      if (!signal.aborted) show(null);
    }
    return (video, index, show) => {
      const controller = new AbortController();
      assigned.set(video, sources[index % sources.length].id);
      pending.push({ video, index, show, signal: controller.signal });
      pump();
      return () => {
        assigned.delete(video);
        controller.abort();
        video.pause();
        video.removeAttribute("src");
        video.load();
      };
    };
  }
  function qualitySample(videos) {
    return videos.map((v) => {
      const quality = v.getVideoPlaybackQuality?.();
      return {
        frames: quality?.totalVideoFrames,
        dropped: quality?.droppedVideoFrames,
        time: v.currentTime,
        playing: !v.paused && v.readyState >= 2
      };
    });
  }
  function smoothPlayback(before, after, paints, ms) {
    if (!before.length || before.length !== after.length || ms < 2500 || paints * 1e3 / ms < 24) return false;
    return after.every((v, i) => {
      if (!v.playing) return false;
      const frames = v.frames - before[i].frames, dropped = v.dropped - before[i].dropped;
      if (Number.isFinite(frames) && Number.isFinite(dropped))
        return frames >= ms / 200 && dropped >= 0 && dropped <= frames * 0.08;
      return v.time - before[i].time >= ms / 1e3 * 0.85;
    });
  }

  // wall.tsx
  var { useState: S2, useEffect: E2, useRef: R } = React;
  function Tile({ index, load, paused, open, t }) {
    const ref = R(null);
    const [clip, show] = S2(void 0), [blocked, block] = S2(false);
    E2(() => load(ref.current, index, show), [load, index]);
    E2(() => {
      const video = ref.current;
      if (!clip || paused) {
        video.pause();
        return;
      }
      let alive = true;
      video.muted = true;
      video.play().then(() => {
        if (alive) block(false);
      }).catch(() => {
        if (alive) block(true);
      });
      return () => {
        alive = false;
        video.pause();
      };
    }, [clip, paused]);
    function select() {
      const video = ref.current;
      if (blocked) {
        video.play().then(() => block(false)).catch(() => show(null));
        return;
      }
      open({ ...clip, time: video.currentTime, startMuted: true });
    }
    const label = clip ? clip.name : clip === null ? t("Non disponibile", "Unavailable") : t("Caricamento\u2026", "Loading\u2026");
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "wall-tile",
        disabled: !clip,
        title: label,
        onClick: select,
        "data-state": blocked || clip === null ? "failed" : clip ? "ready" : "loading"
      },
      /* @__PURE__ */ React.createElement(
        "video",
        {
          ref,
          muted: true,
          playsInline: true,
          loop: true,
          preload: "auto",
          disablePictureInPicture: true,
          onError: () => {
            if (clip) show(null);
          },
          "aria-hidden": "true"
        }
      ),
      /* @__PURE__ */ React.createElement("span", null, blocked ? t("\u25B6 Riproduci", "\u25B6 Play") : label)
    );
  }
  function Grid({ sources, t, open, suspended, shuffle }) {
    const grid = R(null);
    const load = React.useMemo(() => wallLoader(sources), [sources]);
    const [size2, resize] = S2(4), [stopped, stop] = S2(false), [hidden, hide] = S2(document.hidden);
    const [health, report] = S2("checking"), [reduced, warn] = S2(false);
    const paused = suspended || stopped || hidden;
    E2(() => {
      const visibility = () => hide(document.hidden);
      document.addEventListener("visibilitychange", visibility);
      return () => document.removeEventListener("visibilitychange", visibility);
    }, []);
    function change(n, automatic = false) {
      report("checking");
      warn(automatic);
      resize(n);
    }
    E2(() => {
      if (paused) return;
      report("checking");
      let frame, paints = 0, start = 0, before = null, poor = 0;
      const timeout = setTimeout(() => {
        if (size2 > 4 && grid.current?.querySelector("[data-state=loading]")) change(size2 === 16 ? 9 : 4, true);
      }, 2e4);
      function result(ok) {
        poor = ok ? 0 : poor + 1;
        report(ok ? "smooth" : "slow");
        if (size2 > 4 && poor >= 2) {
          change(size2 === 16 ? 9 : 4, true);
          return false;
        }
        return true;
      }
      function check(now) {
        const root = grid.current;
        if (!root || document.hidden) return;
        if (!before) {
          if (!root.querySelector("[data-state=loading]")) {
            before = qualitySample(Array.from(root.querySelectorAll("video")));
            start = now;
            paints = 0;
          }
        } else if (now - start >= 3e3) {
          const after = qualitySample(Array.from(root.querySelectorAll("video")));
          if (!result(smoothPlayback(before, after, paints, now - start))) return;
          before = null;
        } else paints++;
        frame = requestAnimationFrame(check);
      }
      frame = requestAnimationFrame(check);
      return () => {
        clearTimeout(timeout);
        cancelAnimationFrame(frame);
      };
    }, [size2, paused]);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "line wall-tools" }, /* @__PURE__ */ React.createElement("div", { className: "rotation-options", role: "group", "aria-label": t("Griglia", "Grid") }, [4, 9, 16].map((n) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: n,
        "aria-pressed": size2 === n,
        disabled: n > size2 && (paused || health !== "smooth" || n === 16 && size2 === 4),
        onClick: () => {
          if (n !== size2) change(n);
        }
      },
      Math.sqrt(n),
      " \xD7 ",
      Math.sqrt(n)
    ))), /* @__PURE__ */ React.createElement("button", { onClick: () => stop(!stopped) }, stopped ? t("\u25B6 Riprendi", "\u25B6 Resume") : t("\u2161 Pausa", "\u2161 Pause")), /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: shuffle }, "\u21BB ", t("Rimescola", "Shuffle"))), /* @__PURE__ */ React.createElement("div", { className: "wall wall-" + size2, ref: grid }, Array.from({ length: size2 }, (_, index) => /* @__PURE__ */ React.createElement(Tile, { key: index, ...{ index, load, paused, open, t } }))), /* @__PURE__ */ React.createElement("p", { className: "wall-note", role: "status" }, reduced && t("Griglia ridotta per migliorare la fluidit\xE0. ", "Grid reduced for smoother playback. "), paused ? t("In pausa.", "Paused.") : health === "checking" ? t("Verifica della fluidit\xE0 in corso\u2026", "Checking playback\u2026") : health === "slow" ? t("Riproduzione irregolare. Le griglie pi\xF9 grandi restano disattivate.", "Uneven playback. Larger grids remain disabled.") : size2 < 16 ? t("Puoi aumentare la griglia.", "You can enlarge the grid.") : t("Riproduzione fluida.", "Smooth playback.")), /* @__PURE__ */ React.createElement("p", null, t("Scegli un video per aprirlo nel lettore.", "Select a video to open it in the player.")));
  }
  function VideoWall({ api: api2, t, open, suspended, manage }) {
    const [round, shuffle] = S2(0), [sources, set] = S2(null);
    E2(() => {
      let alive = true;
      api2("wall").then((rows) => {
        if (alive) set(rows);
      }).catch(() => {
        if (alive) set(false);
      });
      return () => {
        alive = false;
      };
    }, [round]);
    const refresh = () => {
      set(null);
      shuffle((n) => n + 1);
    };
    if (sources === null) return /* @__PURE__ */ React.createElement("p", { role: "status" }, t("Caricamento\u2026", "Loading\u2026"));
    if (!sources || !sources.length) return /* @__PURE__ */ React.createElement("section", { className: "empty" }, /* @__PURE__ */ React.createElement("h3", null, sources ? t("Nessun video disponibile", "No available videos") : t("Caricamento non riuscito", "Loading failed")), /* @__PURE__ */ React.createElement("button", { onClick: refresh }, t("Riprova", "Retry")), manage);
    return /* @__PURE__ */ React.createElement(Grid, { ...{ sources, t, open, suspended }, shuffle: refresh });
  }

  // roulette.ts
  function randomStart(duration2, seconds2) {
    return Math.random() * (duration2 > seconds2 ? duration2 - seconds2 : duration2 / 2);
  }
  function roulette(video, sources, seconds2, update) {
    let active2 = null, clip = null, held = false, closed = false, ready = false;
    let elapsed = 0, previous = 0, seeking = false, suspended = false;
    function remaining() {
      return Math.max(0, Math.ceil(seconds2 - elapsed - 1e-6));
    }
    function publish(status) {
      if (!closed) update({ status, clip, held, left: remaining() });
    }
    function reset() {
      previous = video.currentTime;
    }
    function onSeek() {
      seeking = true;
    }
    function onSeeked() {
      seeking = false;
      reset();
    }
    function tick() {
      if (!ready || seeking || video.seeking || suspended) return;
      if (!held) elapsed += Math.max(0, video.currentTime - previous);
      reset();
      if (!held && remaining() === 0) next();
      else publish("ready");
    }
    function ended() {
      if (ready && !held) next();
    }
    function failed() {
      if (!ready) return;
      ready = false;
      publish("failed");
    }
    async function next() {
      if (closed || active2) return;
      const controller = new AbortController();
      active2 = controller;
      const signal = controller.signal;
      ready = false;
      held = false;
      elapsed = 0;
      video.pause();
      publish("loading");
      try {
        const choices = await sources(clip?.id || "");
        signal.throwIfAborted();
        if (!choices.length) return publish("empty");
        const selected = await loadPose(video, choices, signal, void 0, (d) => randomStart(d, seconds2));
        signal.throwIfAborted();
        clip = selected;
        ready = true;
        onSeeked();
        publish("ready");
        if (suspended) return;
        video.play().catch((error) => {
          if (closed || signal.aborted || clip !== selected || !ready) return;
          if (error.name === "NotAllowedError") publish("blocked");
          else if (error.name !== "AbortError") failed();
        });
      } catch {
        if (!signal.aborted) publish("failed");
      } finally {
        active2 = null;
      }
    }
    function toggle() {
      if (!ready) return;
      held = !held;
      reset();
      if (!held) {
        if (video.ended) return next();
        elapsed = 0;
      }
      publish("ready");
    }
    function resize(value) {
      seconds2 = value;
      elapsed = 0;
      reset();
      if (ready) publish("ready");
    }
    function suspend(value) {
      suspended = value;
      if (value) video.pause();
      reset();
    }
    const handlers = { timeupdate: tick, seeking: onSeek, seeked: onSeeked, ended, error: failed };
    for (const [event, handler] of Object.entries(handlers)) video.addEventListener(event, handler);
    function close() {
      closed = true;
      active2?.abort();
      for (const [event, handler] of Object.entries(handlers)) video.removeEventListener(event, handler);
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    return { next, toggle, resize, suspend, close };
  }

  // rotation.tsx
  function Roulette({ Player, api: api2, t, manage, suspended }) {
    const [seconds2, choose] = React.useState(30);
    const [state, set] = React.useState(null);
    const control = React.useRef(null);
    const player = React.useRef(null);
    React.useLayoutEffect(() => {
      if (!player.current) return;
      const session = roulette(player.current, (id) => api2("poses", { id }), seconds2, set);
      control.current = session;
      session.next();
      return () => session.close();
    }, [!!state]);
    React.useLayoutEffect(() => {
      control.current?.suspend(suspended);
    }, [suspended, !!state]);
    const intervals = /* @__PURE__ */ React.createElement("div", { className: "rotation-options", role: "group", "aria-label": t("Intervallo", "Interval") }, [15, 30, 60].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, "aria-pressed": seconds2 === n, onClick: () => {
      choose(n);
      control.current?.resize(n);
    } }, n, " s")));
    if (!state) return /* @__PURE__ */ React.createElement("section", { className: "box" }, /* @__PURE__ */ React.createElement("h3", null, t("Quanto vuoi guardare di ogni video?", "How long should each clip play?")), /* @__PURE__ */ React.createElement("p", null, t("Parti da un punto casuale. Quando trovi una scena interessante, premi \u201CResta qui\u201D per continuare a guardarla.", "Start at a random point. When you find a scene you like, choose \u201CStay here\u201D to keep watching.")), /* @__PURE__ */ React.createElement("div", { className: "line" }, intervals, /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => set({ status: "loading" }) }, "\u25B6 ", t("Avvia Roulette", "Start Roulette"))));
    const { status, clip, held, left } = state;
    const ready = status === "ready" || status === "blocked";
    const controls = /* @__PURE__ */ React.createElement("div", { className: "rotation" }, ready ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("strong", { title: clip.name }, clip.name), intervals, /* @__PURE__ */ React.createElement("button", { className: "capture", onClick: () => control.current.toggle() }, held ? t("Riprendi rotazione", "Resume rotation") : t("Resta qui", "Stay here")), /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => control.current.next() }, t("Successivo", "Next"), " ", held ? "" : left + " s", " \u2192"), status === "blocked" && /* @__PURE__ */ React.createElement("span", { role: "status" }, t("Premi \u25B6 per riprodurre.", "Press \u25B6 to play."))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", { role: "status" }, status === "loading" ? t("Cerco una scena\u2026", "Finding a scene\u2026") : status === "empty" ? t("Nessun video disponibile.", "No available videos.") : t("Non riesco a riprodurre questi video.", "Could not play these videos.")), status === "empty" && manage, status !== "loading" && /* @__PURE__ */ React.createElement("button", { onClick: () => control.current.next() }, t("Riprova", "Retry"))));
    return /* @__PURE__ */ React.createElement(Player, { id: clip?.id, catalog: true, t, rotation: { player, controls, ready, held } });
  }

  // moments.tsx
  function SaveMoment({ player, id, api: api2, t, timestamp: timestamp2, reference = false }) {
    const [status, setStatus] = React.useState(null);
    React.useEffect(() => {
      if (!status || status.pending) return;
      const timeout = setTimeout(() => setStatus(null), 3e3);
      return () => clearTimeout(timeout);
    }, [status]);
    async function save() {
      const video = player.current;
      if (!video || video.readyState < 2 || video.seeking) {
        setStatus({ failed: true });
        return;
      }
      const ms = Math.floor(video.currentTime * 1e3);
      setStatus({ pending: true });
      try {
        await api2("saveMoment", { id, ms });
        setStatus({ ms });
        window.dispatchEvent(new Event("moment-saved"));
      } catch {
        setStatus({ failed: true });
      }
    }
    return /* @__PURE__ */ React.createElement("button", { className: "capture", disabled: status?.pending, onClick: save, "aria-live": "polite" }, status?.pending ? t("Salvataggio\u2026", "Saving\u2026") : status?.failed ? t("Non salvato \xB7 Riprova", "Not saved \xB7 Retry") : status ? "\u2713 " + t("Salvato a ", "Saved at ") + timestamp2(status.ms / 1e3) : "\u2605 " + (reference ? t("Salva riferimento", "Save reference") : t("Salva momento", "Save moment")));
  }
  function Moments({ rows, t, canPlay: canPlay2, open, remove, timestamp: timestamp2, paused }) {
    const grid = React.useRef(null);
    const [failed, setFailed] = React.useState({});
    React.useEffect(() => {
      if (paused) return;
      const video = document.createElement("video");
      video.muted = true;
      const controller = new AbortController(), signal = controller.signal;
      async function preview() {
        for (const row of rows.slice(0, 36)) {
          if (!canPlay2(row)) continue;
          const canvas = grid.current.querySelector('[data-moment="' + row.moment + '"]');
          if (!canvas || canvas.width !== 0) continue;
          try {
            await loadPose(video, [row], signal, +row.ms / 1e3);
            signal.throwIfAborted();
            if (canvas.hidden) setFailed((previous) => ({ ...previous, [row.moment]: false }));
            canvas.width = 480;
            canvas.height = 270;
            const scale = Math.min(480 / video.videoWidth, 270 / video.videoHeight);
            const w = video.videoWidth * scale, h = video.videoHeight * scale;
            canvas.getContext("2d").drawImage(video, (480 - w) / 2, (270 - h) / 2, w, h);
          } catch {
            if (signal.aborted) return;
            setFailed((previous) => ({ ...previous, [row.moment]: true }));
          }
        }
      }
      function release() {
        video.removeAttribute("src");
        video.load();
      }
      preview().finally(release);
      return () => controller.abort();
    }, [rows, paused]);
    return /* @__PURE__ */ React.createElement("div", { className: "grid", ref: grid }, rows.slice(0, 36).map((row) => {
      const time = +row.ms / 1e3, ready = canPlay2(row);
      const label = timestamp2(time) + "." + String(+row.ms % 1e3).padStart(3, "0");
      return /* @__PURE__ */ React.createElement("section", { className: "saved", key: row.moment }, /* @__PURE__ */ React.createElement("button", { className: "moment", disabled: !ready, title: row.name, onClick: () => open({ ...row, time }) }, ready && /* @__PURE__ */ React.createElement("canvas", { hidden: !!failed[row.moment], width: "0", "data-moment": row.moment }), /* @__PURE__ */ React.createElement("small", { hidden: ready && !failed[row.moment] }, ready ? t("Anteprima non disponibile", "Preview unavailable") : row.status === "offline" ? t("Disco scollegato \xB7 Video non disponibile", "Drive offline \xB7 Video unavailable") : t("Video non disponibile", "Video unavailable")), /* @__PURE__ */ React.createElement("span", null, row.name), /* @__PURE__ */ React.createElement("b", null, label)), /* @__PURE__ */ React.createElement("button", { className: "forget", onClick: () => remove(row) }, t("Rimuovi momento", "Remove moment")));
    }));
  }

  // explore.tsx
  function Explore({ api: api2, open, t, timestamp: timestamp2, paused, manage }) {
    const [round, shuffle] = React.useState(0);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("span", null, t("Scegli un fotogramma per iniziare da l\xEC.", "Choose a frame to start there.")), /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => shuffle((n) => n + 1) }, "\u21BB ", t("Rimescola", "Shuffle"))), /* @__PURE__ */ React.createElement(Gallery, { key: round, ...{ api: api2, open, t, timestamp: timestamp2, paused, manage } }));
  }
  function Gallery({ api: api2, open, t, timestamp: timestamp2, paused, manage }) {
    const [frames, setFrames] = React.useState([]);
    const [phase, setPhase] = React.useState("ready");
    const end = React.useRef(null);
    const urls = React.useRef([]);
    const last = React.useRef("");
    React.useEffect(() => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    }, []);
    React.useEffect(() => {
      if (paused || phase !== "ready" || !window.IntersectionObserver) return;
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setPhase("loading");
      }, { rootMargin: "400px" });
      observer.observe(end.current);
      return () => observer.disconnect();
    }, [phase, paused]);
    React.useEffect(() => {
      if (paused || phase !== "loading") return;
      const controller = new AbortController(), signal = controller.signal;
      const video = document.createElement("video");
      video.muted = true;
      video.preload = "auto";
      async function batch() {
        const sources = await api2("poses", { id: last.current });
        signal.throwIfAborted();
        if (!sources.length) return setPhase("empty");
        for await (const { source, time } of exploreFrames(video, sources, signal)) {
          const blob = await thumbnail(video);
          signal.throwIfAborted();
          const url = URL.createObjectURL(blob);
          urls.current.push(url);
          last.current = source.id;
          setFrames((rows) => [...rows, { ...source, time, url }]);
        }
        setPhase("ready");
      }
      batch().catch(() => {
        if (!signal.aborted) setPhase("failed");
      });
      return () => {
        controller.abort();
        video.removeAttribute("src");
        video.load();
      };
    }, [phase, paused]);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "grid" }, frames.map((frame) => /* @__PURE__ */ React.createElement("button", { className: "moment", key: frame.url, onClick: () => open(frame), title: frame.name }, /* @__PURE__ */ React.createElement("img", { loading: "lazy", src: frame.url, alt: "" }), /* @__PURE__ */ React.createElement("span", null, frame.name), /* @__PURE__ */ React.createElement("b", null, timestamp2(frame.time))))), /* @__PURE__ */ React.createElement("div", { className: "line", ref: end, role: "status" }, phase === "loading" && t("Cerco fotogrammi\u2026", "Finding frames\u2026"), phase === "empty" && /* @__PURE__ */ React.createElement(React.Fragment, null, t("Nessun video disponibile per Esplora.", "No videos available to explore."), manage), phase === "failed" && t("Impossibile estrarre altri fotogrammi. Verifica i file e i codec del browser.", "Could not extract more frames. Check files and browser codecs."), (phase === "ready" || phase === "failed") && /* @__PURE__ */ React.createElement("button", { onClick: () => setPhase("loading") }, phase === "failed" ? t("Riprova", "Retry") : t("Carica altri", "Load more"))));
  }

  // sequence.ts
  function sequenceTimes(start, duration2, step, count) {
    if (!Number.isFinite(start) || start < 0 || !Number.isFinite(duration2) || start >= duration2 || !Number.isFinite(step) || step < 0.01 || !Number.isInteger(count) || count < 1 || count > limit) return [];
    const times = [];
    for (let i = 0; i < count; i++) {
      const time = start + i * step;
      if (time >= duration2) break;
      times.push(time);
    }
    return times;
  }

  // shots.tsx
  var { useState: S3, useEffect: E3, useRef: R2 } = React;
  function stamp(time) {
    return [Math.floor(time / 3600), Math.floor(time / 60) % 60, Math.floor(time) % 60].map((n) => String(n).padStart(2, "0")).join(":");
  }
  function Modal({ children, close, label, keys = void 0 }) {
    const ref = R2(null);
    E3(() => {
      const dialog = ref.current;
      dialog.showModal();
      return () => dialog.close();
    }, []);
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        className: "studio",
        "aria-label": label,
        ref,
        onKeyDown: keys,
        onCancel: (e) => {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      },
      children
    );
  }
  function shotTime(frame) {
    if (!frame.burst && !frame.sequence) return stamp(frame.time);
    const ms = Math.round(frame.time * 1e3);
    return stamp(ms / 1e3) + "." + String(ms % 1e3).padStart(3, "0");
  }
  function Shots({ player, src, duration: duration2, t, close, initialBurst, burstButton, sequence = false }) {
    const [sharp, preferSharp] = S3(true);
    const [mode, choose] = S3(sequence ? "sequence" : "random"), [count, quantity] = S3("12"), [step, interval] = S3(sequence ? "10" : "30");
    const [from, start] = S3("00:00:00"), [to, end] = S3(""), [manual, times] = S3("");
    const [frames, set] = S3([]), [index, open] = S3(-1), [error, warn] = S3("");
    const [progress, report] = S3(null), [saving, save] = S3(false);
    const urls = R2(/* @__PURE__ */ new Set()), job = R2(null), life = R2(new AbortController());
    E3(() => () => {
      life.current.abort();
      job.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current.clear();
    }, []);
    function release(url) {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }
    function keep(blob) {
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      return url;
    }
    function remove(frame) {
      release(frame.url);
      set((list) => list.filter((f) => f !== frame));
    }
    function jump(frame) {
      open(-1);
      player.current.currentTime = frame.time;
      player.current.scrollIntoView({ block: "center" });
    }
    E3(() => {
      if (initialBurst !== void 0) generate(false, initialBurst);
    }, []);
    function photograph() {
      player.current.pause();
      generate(false, player.current.currentTime);
    }
    async function generate(now = false, center2) {
      if (job.current || saving) return;
      const burst = center2 !== void 0;
      const batch = [];
      const sequential = !burst && !now && mode === "sequence";
      if (sequential) player.current.pause();
      const schedule2 = sequential ? sequenceTimes(player.current.currentTime, duration2, +step, +count) : burst ? burstTimes(center2, duration2) : now ? [player.current.currentTime] : plan(mode, duration2, from, to, +count, +step, manual);
      warn("");
      if (burst && frames.length + schedule2.length > limit) {
        warn(t("Spazio insufficiente per la raffica. Elimina qualche scatto prima di riprovare.", "Not enough room for a burst. Remove some shots and try again."));
        return;
      }
      if (!schedule2.length || now && frames.length >= limit) {
        warn(t("Controlla i tempi e la quantit\xE0. Massimo 120 scatti.", "Check times and count. Maximum 120 shots."));
        return;
      }
      const controller = new AbortController();
      job.current = controller;
      const signal = controller.signal;
      const video = now ? player.current : document.createElement("video");
      report({ done: 0, total: schedule2.length, burst });
      try {
        const first = now ? await snapshot(video) : null;
        signal.throwIfAborted();
        if (!await checkExport().catch(() => false)) {
          if (!signal.aborted) warn(t("Il browser ha alterato o bloccato l\u2019immagine di prova. Controlla il permesso di estrazione canvas per questo sito e riprova.", "The browser changed or blocked the test image. Check canvas extraction permissions for this site and retry."));
          return;
        }
        signal.throwIfAborted();
        if (!now) {
          video.muted = true;
          video.playsInline = true;
          video.preload = "auto";
          const ready = waitVideo(video, "loadeddata", signal);
          video.src = src;
          await ready;
        }
        const measure = burst ? measureDetail(video) : null;
        const a = seconds(from), b = to.trim() ? seconds(to) : duration2;
        for (const [i, requested] of schedule2.entries()) {
          signal.throwIfAborted();
          const low = a + i * (b - a) / schedule2.length;
          const high = a + (i + 1) * (b - a) / schedule2.length;
          const options = !burst && mode === "random" && sharp && !now ? candidates(requested, low, high) : [requested];
          const time = now ? requested : await seekShot(video, options, signal);
          const score = measure?.();
          const blob = first || await snapshot(video);
          signal.throwIfAborted();
          if (!burst && !now && i === 0) {
            open(-1);
            frames.forEach((f) => release(f.url));
            set([]);
          }
          const frame = { url: keep(blob), blob, time, sequence: sequential, selected: false };
          if (burst) batch.push({ ...frame, score, burst: true });
          else set((list) => [...list, frame]);
          report({ done: i + 1, total: schedule2.length, burst });
        }
      } catch (err) {
        if (!signal.aborted && err.message === "stripes") {
          warn(t("Lo scatto contiene righe verticali. Prova lo stesso video in un altro browser.", "Vertical stripes detected. Try the same video in another browser."));
        } else if (!signal.aborted) warn(t("Scatto non riuscito. Verifica che il video sia riproducibile e riprova.", "Capture failed. Check playback and retry."));
      } finally {
        if (!now) {
          video.removeAttribute("src");
          video.load();
        }
        job.current = null;
        if (!life.current.signal.aborted) {
          if (batch.length) {
            const ranked = rankBurst(batch, center2);
            set((list) => [...ranked, ...list]);
          }
          report(null);
        }
      }
    }
    const selected = frames.filter((f) => f.selected);
    async function download() {
      save(true);
      warn("");
      try {
        const files = selected.map((f, i) => ({ blob: f.blob, name: "ViceVault-" + (i + 1) + "-" + shotTime(f).replaceAll(":", "-") + ".jpg" }));
        const one = files.length === 1;
        const blob = one ? files[0].blob : await archive(files, life.current.signal);
        if (life.current.signal.aborted) return;
        const link = document.createElement("a");
        link.download = one ? files[0].name : "ViceVault.zip";
        link.href = keep(blob);
        link.click();
        const url = link.href;
        setTimeout(() => release(url), 3e4);
      } catch {
        if (!life.current.signal.aborted) warn(t("Download non riuscito", "Download failed"));
      } finally {
        if (!life.current.signal.aborted) save(false);
      }
    }
    const current = frames[index], busy = !!progress || saving;
    const move = (n) => open((i) => (i + n + frames.length) % frames.length);
    const mark = (frame) => set((list) => list.map((f) => f === frame ? { ...f, selected: !f.selected } : f));
    const select = (frame) => /* @__PURE__ */ React.createElement("button", { "aria-pressed": frame.selected, onClick: () => mark(frame) }, frame.selected ? "\u2713 " : "", frame.selected ? t("Selezionato", "Selected") : t("Seleziona", "Select"));
    return /* @__PURE__ */ React.createElement("section", { className: "shots" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, t("Modalit\xE0 Scatti", "Frame capture")), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("p", null, t("Galleria temporanea. Chiudendo la modalit\xE0 o cambiando video perderai gli scatti non scaricati.", "Temporary gallery. Closing this mode or changing video clears unsaved shots.")), /* @__PURE__ */ React.createElement("div", { className: "shot-row burst-tools" }, /* @__PURE__ */ React.createElement("button", { ref: burstButton, "aria-keyshortcuts": "F", className: "capture", disabled: busy || !duration2, onClick: photograph }, "\u25A3 ", t("Fotografo", "Photographer"), " ", /* @__PURE__ */ React.createElement("kbd", null, "F")), /* @__PURE__ */ React.createElement("span", null, t("Raffica di 1 secondo. I 3 scatti pi\xF9 nitidi sono preselezionati.", "One-second burst. The 3 sharpest shots are preselected."))), mode === "sequence" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, t("Sposta il video sul primo fotogramma e premi Genera scatti. La sequenza si ferma alla fine del video.", "Seek to the first frame and press Generate shots. The sequence stops at the end of the video.")), /* @__PURE__ */ React.createElement("div", { className: "shot-row presets" }, [0.1, 0.25, 0.5, 1, 5, 10].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, disabled: busy, "aria-pressed": +step === n, onClick: () => interval(String(n)) }, n, " s")))), /* @__PURE__ */ React.createElement("fieldset", { disabled: busy }, /* @__PURE__ */ React.createElement("label", null, t("Modalit\xE0", "Mode"), /* @__PURE__ */ React.createElement("select", { value: mode, onChange: (e) => choose(e.target.value) }, sequence && /* @__PURE__ */ React.createElement("option", { value: "sequence" }, t("Sequenza dal punto attuale", "Sequence from playhead")), /* @__PURE__ */ React.createElement("option", { value: "random" }, t("Casuale", "Random")), /* @__PURE__ */ React.createElement("option", { value: "interval" }, t("Intervallo", "Interval")), /* @__PURE__ */ React.createElement("option", { value: "manual" }, t("Manuale", "Manual")))), (mode === "random" || mode === "sequence") && /* @__PURE__ */ React.createElement("label", null, t("Numero foto", "Count"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "1", max: limit, value: count, onChange: (e) => quantity(e.target.value) })), (mode === "interval" || mode === "sequence") && /* @__PURE__ */ React.createElement("label", null, t("Ogni (secondi)", "Every (seconds)"), /* @__PURE__ */ React.createElement("input", { type: "number", min: mode === "sequence" ? 0.01 : 1, step: mode === "sequence" ? "any" : 1, value: step, onChange: (e) => interval(e.target.value) })), mode === "sequence" ? null : mode === "manual" ? /* @__PURE__ */ React.createElement("label", { className: "shot-times" }, t("Minutaggi separati da virgole", "Comma-separated timestamps"), /* @__PURE__ */ React.createElement("input", { value: manual, placeholder: "00:05, 01:25, 01:10:30", onChange: (e) => times(e.target.value) })) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, t("Da", "From"), /* @__PURE__ */ React.createElement("input", { value: from, placeholder: "00:00:00", onChange: (e) => start(e.target.value) })), /* @__PURE__ */ React.createElement("label", null, t("A", "To"), /* @__PURE__ */ React.createElement("input", { value: to, placeholder: stamp(duration2), onChange: (e) => end(e.target.value) })))), mode === "random" && /* @__PURE__ */ React.createElement("div", { className: "shot-row presets" }, [12, 24, 48, 96].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, disabled: busy, "aria-pressed": +count === n, onClick: () => quantity(String(n)) }, n)), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: sharp, disabled: busy, onChange: (e) => preferSharp(e.target.checked) }), t("Preferisci fotogrammi nitidi (pi\xF9 lento)", "Prefer sharper frames (slower)"))), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, progress ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("progress", { value: progress.done, max: progress.total }), /* @__PURE__ */ React.createElement("span", { role: "status" }, progress.done, " / ", progress.total), /* @__PURE__ */ React.createElement("button", { onClick: () => job.current?.abort() }, t("Interrompi", "Stop"))) : /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: saving || !duration2, onClick: () => generate() }, frames.length ? t("Rigenera e sostituisci", "Regenerate and replace") : t("Genera scatti", "Generate shots")), /* @__PURE__ */ React.createElement("button", { disabled: busy || !duration2, onClick: () => generate(true) }, "+ ", t("Scatta ora", "Capture now"))), error && /* @__PURE__ */ React.createElement("p", { role: "alert" }, error), !!frames.length && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("b", null, frames.length, " ", t("scatti", "shots")), /* @__PURE__ */ React.createElement("button", { onClick: () => set((list) => list.map((f) => ({ ...f, selected: selected.length !== frames.length }))) }, selected.length === frames.length ? t("Deseleziona tutti", "Clear selection") : t("Seleziona tutti", "Select all")), /* @__PURE__ */ React.createElement("button", { disabled: busy || !selected.length, onClick: download }, "\u2193 ", t("Scarica", "Download"), " (", selected.length, ")")), /* @__PURE__ */ React.createElement("div", { className: "shot-grid" }, frames.map((f, i) => /* @__PURE__ */ React.createElement("div", { key: f.url }, /* @__PURE__ */ React.createElement("button", { className: "shot-image", disabled: !!progress && (progress.done === 0 || progress.burst), onClick: () => open(i) }, /* @__PURE__ */ React.createElement("img", { loading: "lazy", src: f.url, alt: shotTime(f) }), f.rank > 0 && /* @__PURE__ */ React.createElement("span", { className: "burst-pick" }, "\u2605 ", t("Nitidezza", "Sharpness"), " #", f.rank)), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { onClick: () => jump(f) }, "\u25B6 ", shotTime(f)), select(f), /* @__PURE__ */ React.createElement("button", { "aria-label": t("Elimina", "Delete"), onClick: () => remove(f) }, "\xD7")))))), current && /* @__PURE__ */ React.createElement(Modal, { label: shotTime(current), close: () => open(-1), keys: (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }
    } }, /* @__PURE__ */ React.createElement("img", { className: "shot-large", src: current.url, alt: shotTime(current) }), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { onClick: () => move(-1), "aria-label": t("Precedente", "Previous") }, "\u2190"), /* @__PURE__ */ React.createElement("button", { onClick: () => jump(current) }, "\u25B6 ", shotTime(current)), select(current), /* @__PURE__ */ React.createElement("button", { onClick: () => move(1), "aria-label": t("Successivo", "Next") }, "\u2192"), /* @__PURE__ */ React.createElement("button", { onClick: () => open(-1) }, "\xD7 ", t("Chiudi", "Close")))));
  }

  // localPicker.tsx
  function LocalPicker({ pick, t, source }) {
    const [watch, view] = React.useState(null);
    const [pending, ask] = React.useState(null);
    const [error, fail] = React.useState("");
    const video = React.useRef(null), images = React.useRef(null), folder = React.useRef(null);
    function read(input, kind) {
      const files = Array.from(input.files);
      input.value = "";
      if (!files.length) return;
      fail("");
      if (kind === "video") return pick(localSelection(files, false, files[0].name));
      const all = photos(files, true);
      const top = kind === "folder" ? photos(files, false) : all;
      if (!all.length) return fail(t("Nessuna immagine trovata nella selezione.", "No images found in selection."));
      if (kind === "folder") ask({ top, all, name: files[0].webkitRelativePath.split("/")[0] });
      else choose(all);
    }
    function choose(files) {
      const prefix = pending ? pending.name + " \xB7 " : "";
      ask(null);
      pick(localSelection(files, true, prefix + files.length + t(" immagini", " images")));
    }
    return /* @__PURE__ */ React.createElement("fieldset", { className: "local-picker" }, /* @__PURE__ */ React.createElement("legend", null, t("Dal dispositivo", "From device")), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { onClick: () => video.current.click() }, t("Video locale", "Local video")), /* @__PURE__ */ React.createElement("button", { onClick: () => images.current.click() }, t("Immagini", "Images")), /* @__PURE__ */ React.createElement("button", { onClick: () => folder.current.click() }, t("Cartella di immagini", "Image folder"))), /* @__PURE__ */ React.createElement("input", { hidden: true, ref: video, type: "file", accept: "video/*", onChange: (e) => read(e.target, "video") }), /* @__PURE__ */ React.createElement("input", { hidden: true, ref: images, type: "file", accept: "image/*", multiple: true, onChange: (e) => read(e.target, "images") }), /* @__PURE__ */ React.createElement("input", { hidden: true, ref: folder, type: "file", webkitdirectory: "", multiple: true, onChange: (e) => read(e.target, "folder") }), /* @__PURE__ */ React.createElement("small", null, t("I file restano sul dispositivo e non vengono aggiunti al catalogo.", "Files stay on your device and are never added to the catalog.")), source?.video && /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => view({ id: source.video(), name: source.name, time: 0 }) }, "\u25A3 ", t("Scatti in sequenza", "Sequence capture")), watch && /* @__PURE__ */ React.createElement(Modal, { label: watch.name, close: () => view(null) }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, watch.name), /* @__PURE__ */ React.createElement("button", { onClick: () => view(null) }, "\u2190 ", t("Disegnatore", "Drawing mode"))), /* @__PURE__ */ React.createElement(LocalPlayer, { ...{ watch, t }, direct: true })), pending && /* @__PURE__ */ React.createElement(Modal, { label: pending.name, close: () => ask(null) }, /* @__PURE__ */ React.createElement("h3", null, pending.name), /* @__PURE__ */ React.createElement("p", null, t("Includere anche le immagini nelle sottocartelle?", "Include images in subfolders?")), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { disabled: !pending.top.length, onClick: () => choose(pending.top) }, t("Solo questa cartella", "This folder only"), " \xB7 ", pending.top.length), /* @__PURE__ */ React.createElement("button", { onClick: () => choose(pending.all) }, t("Includi sottocartelle", "Include subfolders"), " \xB7 ", pending.all.length), /* @__PURE__ */ React.createElement("button", { onClick: () => ask(null) }, t("Annulla", "Cancel")))), error && /* @__PURE__ */ React.createElement("div", { role: "alert" }, error));
  }
  function LocalPlayer({ watch, t, direct = false }) {
    const player = React.useRef(null), burstButton = React.useRef(null);
    const [duration2, setDuration] = React.useState(0), [shots, open] = React.useState(direct);
    const [failed, fail] = React.useState(false);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
      "video",
      {
        ref: player,
        className: "local-play",
        controls: true,
        autoPlay: !direct,
        playsInline: true,
        onError: () => fail(true),
        src: watch.id,
        onLoadedMetadata: (e) => {
          e.currentTarget.currentTime = watch.time;
          setDuration(e.currentTarget.duration);
        }
      }
    ), failed ? /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("Video non riproducibile nel browser.", "This browser cannot play the video.")) : shots ? /* @__PURE__ */ React.createElement(Shots, { sequence: true, ...{ player, burstButton, duration: duration2, t }, src: watch.id, initialBurst: void 0, close: () => open(false) }) : /* @__PURE__ */ React.createElement("button", { disabled: !duration2, onClick: () => {
      player.current.pause();
      open(true);
    } }, "\u25A3 ", t("Modalit\xE0 Scatti", "Frame capture")));
  }

  // practice.ts
  var school = [...Array(10).fill(30), ...Array(5).fill(120), 300, 300, 600];
  function firstStage(mode, index, seconds2) {
    if (mode === "memory") return { kind: "observe", duration: 15 };
    return { kind: "draw", duration: mode === "school" ? school[index] : seconds2 };
  }
  function followingStage(mode, index, kind) {
    if (mode === "memory") {
      if (kind === "observe") return { kind: "recall", duration: 60 };
      if (kind === "recall") return { kind: "compare", duration: 0 };
    }
    if (mode === "school" && index === school.length - 1) return { kind: "done", duration: 0 };
    return null;
  }

  // schoolPreview.ts
  function previewTime(duration2, previous) {
    const end = Math.max(0, duration2 - 0.05);
    if (previous === void 0) return Math.random() * end;
    const gap = Math.min(2, end / 4);
    const left = Math.max(0, previous - gap), right = Math.min(end, previous + gap);
    const t = Math.random() * (left + end - right);
    return t < left ? t : right + (t - left);
  }
  function schoolPreview(video, sources, update, capture = thumbnail) {
    const controller = new AbortController(), signal = controller.signal;
    const slots = school.map(() => ({ pose: null, pending: true, failed: false }));
    const waiting2 = school.map((_, i) => i);
    let running = false;
    function publish() {
      update(slots.slice());
    }
    async function process() {
      if (running || signal.aborted) return;
      running = true;
      while (waiting2.length && !signal.aborted) {
        const index = waiting2.shift();
        const old = slots[index].pose;
        try {
          const choices = await sources(old?.id || slots[index - 1]?.pose?.id || "");
          signal.throwIfAborted();
          const source = await loadPose(video, choices, signal, void 0, (duration2, candidate) => previewTime(duration2, candidate.id === old?.id ? old.time : void 0));
          signal.throwIfAborted();
          const time = video.currentTime;
          const blob = await capture(video, 960, 960);
          signal.throwIfAborted();
          const pose = { id: source.id, name: source.name, time, url: URL.createObjectURL(blob) };
          slots[index] = { pose, pending: false, failed: false };
          if (old) URL.revokeObjectURL(old.url);
        } catch {
          if (signal.aborted) return;
          slots[index] = { pose: old, pending: false, failed: true };
        }
        publish();
      }
      running = false;
    }
    function replace(index) {
      if (signal.aborted || slots[index].pending) return;
      slots[index] = { ...slots[index], pending: true, failed: false };
      waiting2.unshift(index);
      publish();
      process();
    }
    function close() {
      controller.abort();
      video.removeAttribute("src");
      video.load();
      for (const { pose } of slots) if (pose) URL.revokeObjectURL(pose.url);
    }
    publish();
    process();
    return { replace, close };
  }
  function approvedPoses(slots) {
    if (slots.length !== school.length || slots.some((s) => s.pending || !s.pose)) return null;
    return slots.map(({ pose: { id, name, time } }) => ({ id, name, time }));
  }

  // preview.tsx
  var duration = (i) => Math.floor(school[i] / 60) + ":" + String(school[i] % 60).padStart(2, "0");
  function Preview({ sources, t, start, back, close }) {
    const queue = React.useRef(null);
    const [slots, update] = React.useState([]);
    const [index, open] = React.useState(-1);
    React.useEffect(() => {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      queue.current = schoolPreview(video, sources, update);
      return () => queue.current.close();
    }, []);
    const approved = approvedPoses(slots);
    const ready = slots.filter((s) => s.pose && !s.pending).length;
    const current = slots[index];
    function replace(i) {
      const slot = slots[i];
      return /* @__PURE__ */ React.createElement("button", { disabled: slot.pending, onClick: () => queue.current.replace(i) }, slot.pending ? t("Carico\u2026", "Loading\u2026") : slot.failed ? t("\u21BB Riprova", "\u21BB Retry") : t("\u21BB Sostituisci", "\u21BB Replace"));
    }
    function move(step) {
      if (slots[index + step]?.pose) open(index + step);
    }
    return /* @__PURE__ */ React.createElement("div", { className: "school-preview" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, t("Anteprima delle pose", "Pose preview")), /* @__PURE__ */ React.createElement("button", { onClick: back }, "\u2190 ", t("Impostazioni", "Settings")), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("p", null, t("Apri una foto per ingrandirla. Sostituisci solo quelle che non ti convincono. Il timer parte quando inizi la sessione.", "Open a photo to enlarge it. Replace any you dislike. The timer starts when you begin the session.")), /* @__PURE__ */ React.createElement("div", { className: "preview-list" }, slots.map(({ pose, pending, failed }, i) => /* @__PURE__ */ React.createElement("section", { key: i }, /* @__PURE__ */ React.createElement("button", { className: "preview-photo", disabled: !pose, title: pose?.name, onClick: () => open(i) }, pose ? /* @__PURE__ */ React.createElement("img", { src: pose.url, alt: pose.name }) : /* @__PURE__ */ React.createElement("span", null, pending ? t("Carico\u2026", "Loading\u2026") : t("Non disponibile", "Unavailable")), /* @__PURE__ */ React.createElement("b", null, i + 1, " \xB7 ", duration(i))), failed && pose && /* @__PURE__ */ React.createElement("small", null, t("Sostituzione non riuscita", "Replacement failed")), replace(i)))), /* @__PURE__ */ React.createElement("div", { className: "shot-row preview-start" }, /* @__PURE__ */ React.createElement("b", { role: "status" }, ready, " / ", school.length, " ", t("pose pronte", "poses ready"), " \xB7 35 min"), slots.some((s) => s.failed && !s.pose) && /* @__PURE__ */ React.createElement("button", { onClick: () => slots.forEach((s, i) => {
      if (!s.pose && s.failed) queue.current.replace(i);
    }) }, t("Riprova mancanti", "Retry missing")), /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: !approved, onClick: () => start(approved) }, t("Inizia sessione", "Start session"), " \u2192")), current?.pose && /* @__PURE__ */ React.createElement(Modal, { label: current.pose.name, close: () => open(-1), keys: (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }
    } }, /* @__PURE__ */ React.createElement("img", { className: "shot-large", src: current.pose.url, alt: current.pose.name }), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { disabled: !slots[index - 1]?.pose, onClick: () => move(-1), "aria-label": t("Precedente", "Previous") }, "\u2190"), /* @__PURE__ */ React.createElement("b", null, t("Posa", "Pose"), " ", index + 1, " \xB7 ", duration(index)), current.failed && /* @__PURE__ */ React.createElement("small", null, t("Foto originale mantenuta", "Original kept")), replace(index), /* @__PURE__ */ React.createElement("button", { onClick: () => slots[index + 1]?.pose ? move(1) : open(-1) }, t("Tieni", "Keep"), " \u2192"), /* @__PURE__ */ React.createElement("button", { onClick: () => open(-1) }, "\xD7 ", t("Griglia", "Grid")))));
  }

  // cues.ts
  function warningFor(seconds2) {
    let pending = seconds2 > 5;
    return (remaining) => {
      if (!pending || remaining > 5e3) return false;
      pending = false;
      return remaining > 0;
    };
  }
  function poseAudio(unavailable) {
    let context = null;
    function stop() {
      const current = context;
      context = null;
      current?.close().catch(() => {
      });
    }
    function fail() {
      stop();
      unavailable();
    }
    function enable() {
      try {
        const current = context ?? new AudioContext();
        context = current;
        current.resume().catch(() => {
          if (context === current) fail();
        });
      } catch {
        fail();
      }
    }
    function play(change) {
      if (!context || context.state !== "running" || document.hidden) return;
      try {
        const now = context.currentTime;
        const tones = change ? [660, 880] : [440];
        for (const [i, hz] of tones.entries()) {
          const at = now + i * 0.14;
          const tone = context.createOscillator(), gain = context.createGain();
          tone.frequency.value = hz;
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(0.075, at + 0.012);
          gain.gain.exponentialRampToValueAtTime(1e-4, at + 0.12);
          tone.connect(gain);
          gain.connect(context.destination);
          tone.start(at);
          tone.stop(at + 0.13);
        }
      } catch {
        fail();
      }
    }
    return { enable, stop, play };
  }

  // poseSubjects.tsx
  function PoseSubjects({ api: api2, t, selected, change }) {
    const [rows, set] = React.useState(null), [query, search] = React.useState("");
    const [retry, refresh] = React.useState(0);
    React.useEffect(() => {
      let alive = true;
      api2("poseSubjects").then((data) => {
        if (alive) set(data);
      }).catch(() => {
        if (alive) set(false);
      });
      return () => {
        alive = false;
      };
    }, [retry]);
    const matches = rows && rows.filter((r) => (r.name + " " + r.path).toLowerCase().includes(query.trim().toLowerCase()));
    const same = (a, b) => a.library === b.library && a.name === b.name;
    function toggle(row) {
      change(selected.some((item) => same(item, row)) ? selected.filter((item) => !same(item, row)) : [...selected, row]);
    }
    return /* @__PURE__ */ React.createElement("details", { className: "pose-subjects" }, /* @__PURE__ */ React.createElement("summary", null, t("Filtro soggetti", "Subject filter"), " \xB7 ", selected.length || t("Tutti", "All")), selected.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, selected.map((row) => /* @__PURE__ */ React.createElement("button", { key: row.id, title: row.path, onClick: () => toggle(row) }, "\xD7 ", row.name)), /* @__PURE__ */ React.createElement("button", { onClick: () => change([]) }, t("Azzera filtro", "Clear filter"))), rows === false ? /* @__PURE__ */ React.createElement("button", { onClick: () => refresh(retry + 1) }, t("Caricamento non riuscito. Riprova", "Loading failed. Retry")) : rows === null ? /* @__PURE__ */ React.createElement("p", null, t("Caricamento\u2026", "Loading\u2026")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("input", { type: "search", "aria-label": t("Cerca soggetti", "Search subjects"), placeholder: t("Cerca soggetto o libreria\u2026", "Search subject or library\u2026"), value: query, onChange: (e) => search(e.target.value) }), /* @__PURE__ */ React.createElement("div", { className: "pose-results" }, matches.map((row) => /* @__PURE__ */ React.createElement("label", { key: row.id }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: selected.some((item) => same(item, row)), onChange: () => toggle(row) }), /* @__PURE__ */ React.createElement("span", null, row.name, " \xB7 ", row.total, /* @__PURE__ */ React.createElement("small", null, row.path)))), !matches.length && /* @__PURE__ */ React.createElement("p", null, t("Nessun soggetto disponibile", "No available subjects")))));
  }

  // zoom.ts
  var center = { x: 0, y: 0 };
  var initial = { ...center, scale: 1 };
  var clamp = (value, max) => Math.max(-max, Math.min(max, value));
  function moveView(view, scale, from, to, width, height, aspect) {
    if (!width || !height || !(aspect > 0)) return view;
    scale = Math.max(1, Math.min(8, scale));
    if (scale === 1) return initial;
    const ratio = scale / view.scale;
    const maxX = Math.max(0, (Math.min(width, height * aspect) * scale - width) / 2);
    const maxY = Math.max(0, (Math.min(height, width / aspect) * scale - height) / 2);
    return { scale, x: clamp(to.x + (view.x - from.x) * ratio, maxX), y: clamp(to.y + (view.y - from.y) * ratio, maxY) };
  }
  function zoomControls(button, layer, video, display) {
    let view = initial, dragged = false;
    const points = /* @__PURE__ */ new Map();
    function move(scale, from = center, to = from) {
      const { width, height } = button.getBoundingClientRect();
      const media = poseMedia(video);
      const next = moveView(view, scale, from, to, width, height, media.width / media.height);
      layer.style.transform = next.scale === 1 ? "" : `translate(${next.x}px,${next.y}px) scale(${next.scale})`;
      if (next.scale !== view.scale) display(next.scale);
      view = next;
    }
    function point(e) {
      const rect = button.getBoundingClientRect();
      return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 };
    }
    function wheel(e) {
      if (!e.deltaY || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaMode === 0 ? e.deltaY : e.deltaY * 32;
      move(view.scale * Math.exp(-clamp(delta, 160) * 25e-4), point(e));
    }
    function down(e) {
      if (e.button !== 0 || points.size >= 2) return;
      dragged = points.size > 0;
      button.setPointerCapture(e.pointerId);
      points.set(e.pointerId, point(e));
    }
    function gesture(e) {
      const from = points.get(e.pointerId);
      if (!from) return;
      const to = point(e);
      if (!dragged && Math.hypot(to.x - from.x, to.y - from.y) < 5) return;
      dragged = true;
      points.set(e.pointerId, to);
      if (points.size === 1) {
        move(view.scale, from, to);
        return;
      }
      const [other] = Array.from(points.values()).filter((p) => p !== to);
      const distance = (p) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      const midpoint = (p) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
      move(view.scale * distance(to) / distance(from), midpoint(from), midpoint(to));
    }
    function up(e) {
      points.delete(e.pointerId);
    }
    function click(e) {
      if (dragged && e.detail !== 0) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    const resize = () => move(view.scale);
    const observer = new ResizeObserver(resize);
    observer.observe(button);
    video.addEventListener("resize", resize);
    button.addEventListener("wheel", wheel, { passive: false });
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointermove", gesture);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
    button.addEventListener("lostpointercapture", up);
    button.addEventListener("click", click);
    function close() {
      observer.disconnect();
      video.removeEventListener("resize", resize);
      button.removeEventListener("wheel", wheel);
      button.removeEventListener("pointerdown", down);
      button.removeEventListener("pointermove", gesture);
      button.removeEventListener("pointerup", up);
      button.removeEventListener("pointercancel", up);
      button.removeEventListener("lostpointercapture", up);
      button.removeEventListener("click", click);
      layer.style.transform = "";
    }
    return { step: (factor) => move(view.scale * factor), reset: () => move(1), close };
  }

  // grid.ts
  function gridPath(width, height, layout) {
    if (!(width > 0 && height > 0)) return "";
    const lines = [];
    if (layout === "squares") {
      const step = Math.max(width, height) / 8;
      for (let i = -3; i <= 3; i++) {
        const x = width / 2 + i * step, y = height / 2 + i * step;
        if (x > 0 && x < width) lines.push(`M${x} 0V${height}`);
        if (y > 0 && y < height) lines.push(`M0 ${y}H${width}`);
      }
    } else {
      const n = Number(layout);
      if (![3, 4, 8].includes(n)) return "";
      for (let i = 1; i < n; i++) {
        lines.push(`M${width * i / n} 0V${height}`, `M0 ${height * i / n}H${width}`);
      }
    }
    return lines.join(" ");
  }

  // silhouette.ts
  function analyzePose(pixels, width, height) {
    const gray = new Uint8Array(width * height);
    const hist = new Uint32Array(256);
    let sum = 0;
    for (let i = 0; i < gray.length; i++) {
      const j = i * 4;
      const value = 77 * pixels[j] + 150 * pixels[j + 1] + 29 * pixels[j + 2] >> 8;
      gray[i] = value;
      hist[value]++;
      sum += value;
    }
    let count = 0, partial = 0, best = -1, threshold = 128;
    for (let i = 0; i < 255; i++) {
      partial += hist[i] * i;
      count += hist[i];
      const other = gray.length - count;
      if (!count || !other) continue;
      const a = partial / count, b = (sum - partial) / other;
      const score = count * other * (a - b) ** 2;
      if (score > best) {
        best = score;
        let next = i + 1;
        while (!hist[next]) next++;
        threshold = Math.floor((i + next) / 2);
      }
    }
    let balance = 0;
    for (let x = 0; x < width; x++) {
      balance += gray[x] <= threshold ? 1 : -1;
      balance += gray[gray.length - width + x] <= threshold ? 1 : -1;
    }
    for (let y = 1; y < height - 1; y++) {
      balance += gray[y * width] <= threshold ? 1 : -1;
      balance += gray[(y + 1) * width - 1] <= threshold ? 1 : -1;
    }
    return { gray, width, height, threshold, lightSubject: balance > 0 };
  }
  function paintPose(model, offset, invert, pixels) {
    const { gray, width, height, threshold, lightSubject } = model;
    const cutoff = Math.max(0, Math.min(254, threshold + offset));
    const reverse = lightSubject !== invert;
    for (let y = 0; y < height; y++) {
      const row = y * width, above = Math.max(0, row - width), below = Math.min(gray.length - width, row + width);
      for (let x = 0; x < width; x++) {
        const l = Math.max(0, x - 1), r = Math.min(width - 1, x + 1);
        const sum = gray[above + l] + gray[above + x] + gray[above + r] + gray[row + l] + gray[row + x] + gray[row + r] + gray[below + l] + gray[below + x] + gray[below + r];
        const value = sum <= cutoff * 9 !== reverse ? 0 : 255;
        const j = (row + x) * 4;
        pixels[j] = pixels[j + 1] = pixels[j + 2] = value;
        pixels[j + 3] = 255;
      }
    }
  }

  // drawing.tsx
  var { useState: S4, useEffect: E4, useRef: R3 } = React;
  var clock = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  function Reference({ player, pose, api: api2, t, pause }) {
    const [state, set] = S4("idle");
    const alive = R3(true);
    E4(() => () => {
      alive.current = false;
    }, []);
    async function download() {
      pause();
      set("busy");
      try {
        const blob = await snapshot(player.current);
        if (!alive.current) return;
        const link = document.createElement("a");
        link.download = "ViceVault-" + (String(pose.id).startsWith("blob:") ? "local" : pose.id) + "-" + Math.floor(pose.time * 1e3) + "ms.jpg";
        const url = URL.createObjectURL(blob);
        setTimeout(() => URL.revokeObjectURL(url), 3e4);
        link.href = url;
        link.click();
        set("idle");
      } catch {
        if (alive.current) set("error");
      }
    }
    return /* @__PURE__ */ React.createElement(React.Fragment, null, !String(pose.id).startsWith("blob:") && /* @__PURE__ */ React.createElement(SaveMoment, { player, id: pose.id, api: api2, t, timestamp: (time) => clock(Math.floor(time)), reference: true }), /* @__PURE__ */ React.createElement("button", { onClick: download, disabled: state === "busy" }, state === "error" ? t("Riprova JPEG", "Retry JPEG") : state === "busy" ? "\u2026" : "\u2193 JPEG"));
  }
  function Silhouette({ player, offset, invert, t }) {
    const canvas = R3(null), source = R3(null);
    const [failed, fail] = S4(false);
    React.useLayoutEffect(() => {
      try {
        const media = poseMedia(player.current);
        const scale = Math.min(1, 1440 / Math.max(media.width, media.height));
        const width = canvas.current.width = Math.max(1, Math.round(media.width * scale));
        const height = canvas.current.height = Math.max(1, Math.round(media.height * scale));
        const ctx = canvas.current.getContext("2d", { alpha: false, willReadFrequently: true });
        ctx.drawImage(media.frame, 0, 0, width, height);
        const image = ctx.getImageData(0, 0, width, height);
        source.current = { ctx, image, model: analyzePose(image.data, width, height) };
      } catch {
        fail(true);
      }
    }, [player]);
    React.useLayoutEffect(() => {
      if (!source.current) return;
      const { ctx, image, model } = source.current;
      paintPose(model, offset, invert, image.data);
      ctx.putImageData(image, 0, 0);
    }, [player, offset, invert]);
    return failed ? /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("Silhouette non disponibile. Premi S per tornare alla posa.", "Silhouette unavailable. Press S to return to the pose.")) : /* @__PURE__ */ React.createElement("canvas", { ref: canvas, className: "silhouette", "aria-label": t("Silhouette della posa", "Pose silhouette") });
  }
  function PoseGrid({ player, layout, opacity }) {
    const video = player.current;
    const dimensions = () => {
      const { width: width2, height: height2 } = poseMedia(video);
      return [width2, height2];
    };
    const [size2, resize] = S4(dimensions);
    E4(() => {
      const update = () => resize(dimensions());
      video.addEventListener("resize", update);
      return () => video.removeEventListener("resize", update);
    }, [video]);
    const [width, height] = size2;
    const path = gridPath(width, height, layout);
    if (!path) return null;
    return /* @__PURE__ */ React.createElement("svg", { className: "pose-grid", "aria-hidden": "true", viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "xMidYMid meet" }, /* @__PURE__ */ React.createElement("g", { fill: "none", opacity: opacity / 100 }, /* @__PURE__ */ React.createElement("path", { d: path, vectorEffect: "non-scaling-stroke", stroke: "black", strokeWidth: "2.5", strokeOpacity: ".65" }), /* @__PURE__ */ React.createElement("path", { d: path, vectorEffect: "non-scaling-stroke", stroke: "white", strokeWidth: "1.25" })));
  }
  function Session({ watch, setWatch, Player, sources, approved, mode, seconds: seconds2, api: api2, t, back, close, audio, soundToggle }) {
    const warning = R3(warningFor(0));
    const front = R3(null), backBuffer = R3(null), queue = R3(void 0);
    const [stage, setStage] = S4(() => firstStage(mode, 0, seconds2));
    const remaining = R3(0), deadline = R3(0), count = R3(0);
    const [history, record] = S4([]);
    const [grid, setGrid] = S4(false), [layout, setLayout] = S4("3"), [opacity, setOpacity] = S4(65);
    const toggleGrid = () => setGrid((value) => !value);
    const [mirrored, setMirrored] = S4(false);
    const toggleMirror = () => setMirrored((value) => !value);
    const [monochrome, setMonochrome] = S4(false);
    const [silhouette, setSilhouette] = S4(false);
    const [offset, adjust] = S4(0), [invert, reverse] = S4(false);
    const toggleSilhouette = () => setSilhouette((value) => !value);
    function toggleColor() {
      setSilhouette(false);
      setMonochrome((value) => silhouette || !value);
    }
    const [missed, setMissed] = S4(false);
    const review = R3(null), [index, browse] = S4(null), [loaded, mark] = S4(null);
    const live = history.length - 1, reviewing = index !== null;
    const cursor = reviewing ? index : live, round = cursor + 1;
    const pose = history[cursor], name = pose?.name || "";
    const slot = reviewing ? 2 : pose?.slot ?? -1;
    const player = [front, backBuffer, review][slot];
    const [phase, setPhase] = S4("loading"), [left, display] = S4(seconds2);
    const next = () => queue.current?.next();
    const recall = !reviewing && stage.kind === "recall";
    const timed = stage.duration > 0;
    const done = stage.kind === "done";
    function begin(step) {
      warning.current = warningFor(step.duration);
      if (count.current > 1 || step.kind === "recall" || step.kind === "compare" || step.kind === "done") audio.play(true);
      remaining.current = step.duration * 1e3;
      display(step.duration);
      setStage(step);
      setPhase(document.hidden || !step.duration ? "paused" : "running");
    }
    E4(() => {
      queue.current = poseQueue(
        [front.current, backBuffer.current],
        sources,
        (slot2, current) => {
          setMissed(false);
          const time = (slot2 === 0 ? front : backBuffer).current.currentTime;
          record((rows) => [...rows, { slot: slot2, name: current.name, id: current.id, time }]);
          begin(firstStage(mode, count.current++, seconds2));
        },
        (state) => {
          if (state === "error" && count.current) {
            setMissed(true);
            const step = firstStage(mode, count.current - 1, seconds2);
            if (mode !== "memory") {
              warning.current = warningFor(step.duration);
              remaining.current = step.duration * 1e3;
              display(step.duration);
            }
            setPhase("paused");
          } else setPhase(state);
        },
        mode === "school" ? school.length : Infinity,
        approved
      );
      next();
      return () => queue.current.close();
    }, []);
    const ready = reviewing ? loaded === "ready" : phase === "running" || phase === "paused";
    const surface2 = R3(null), layer = R3(null), zoom = R3(null);
    const [scale, showScale] = S4(1);
    React.useLayoutEffect(() => {
      showScale(1);
      if (!ready || recall) return;
      const controls = zoomControls(surface2.current, layer.current, player.current, showScale);
      zoom.current = controls;
      return () => {
        controls.close();
        zoom.current = null;
      };
    }, [round, ready, recall, player]);
    const failed = reviewing ? loaded === "error" : phase === "error";
    function visit(target) {
      if (recall || target < 0 || target > live || target === cursor || phase === "loading") return;
      if (phase === "running") pause();
      mark(null);
      browse(target === live ? null : target);
    }
    function advance() {
      if (reviewing) return visit(cursor + 1);
      if (done) return;
      const step = ready && followingStage(mode, live, stage.kind);
      if (step) begin(step);
      else next();
    }
    E4(() => {
      if (!reviewing) return;
      return reviewPose(review.current, pose, mark);
    }, [index]);
    React.useLayoutEffect(() => {
      if (phase !== "running") return;
      deadline.current = performance.now() + remaining.current;
      const hidden = () => {
        if (document.hidden) pause();
      };
      document.addEventListener("visibilitychange", hidden);
      const timer2 = setInterval(() => {
        const ms = deadline.current - performance.now();
        if (ms <= 0) {
          clearInterval(timer2);
          advance();
        } else {
          if (warning.current(ms)) audio.play(false);
          display(Math.ceil(ms / 1e3));
        }
      }, 100);
      return () => {
        clearInterval(timer2);
        document.removeEventListener("visibilitychange", hidden);
      };
    }, [phase, live, stage]);
    function pause() {
      if (phase === "running") remaining.current = Math.max(0, deadline.current - performance.now());
      setPhase(phase === "running" ? "paused" : "running");
    }
    function watchPose() {
      if (isPhoto(pose.id)) return;
      if (phase === "running") pause();
      setWatch({ time: pose.time, id: pose.id, name });
    }
    E4(() => {
      if (watch) return;
      const key = (e) => {
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key.toLowerCase() === "m") {
          e.preventDefault();
          toggleMirror();
          return;
        }
        if (e.key.toLowerCase() === "g") {
          e.preventDefault();
          toggleGrid();
          return;
        }
        if (e.target.tagName === "SELECT") return;
        if (e.key.toLowerCase() === "b") {
          e.preventDefault();
          toggleColor();
        }
        if (e.key.toLowerCase() === "s") {
          e.preventDefault();
          toggleSilhouette();
        }
        if (e.target.tagName === "INPUT") return;
        if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          zoom.current?.step(1.25);
        }
        if (e.key === "-") {
          e.preventDefault();
          zoom.current?.step(0.8);
        }
        if (e.key === "0") {
          e.preventDefault();
          zoom.current?.reset();
        }
        if (e.code === "Space" && !reviewing && timed && ready && e.target.tagName !== "BUTTON") {
          e.preventDefault();
          pause();
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          visit(cursor - 1);
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          advance();
        }
      };
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    }, [phase, watch, cursor, live, stage, silhouette]);
    return /* @__PURE__ */ React.createElement("div", { className: watch ? "drawing watching" : "drawing" }, /* @__PURE__ */ React.createElement("div", { className: "pose-bar" }, /* @__PURE__ */ React.createElement("select", { title: t("Cronologia pose", "Pose history"), "aria-label": t("Cronologia pose", "Pose history"), disabled: recall || live < 1 || phase === "loading", value: cursor, onChange: (e) => visit(+e.target.value) }, history.map((item, i) => /* @__PURE__ */ React.createElement("option", { key: i, value: i }, t("Posa", "Pose"), " ", i + 1, " \xB7 ", clock(Math.floor(item.time)), " \xB7 ", item.name))), /* @__PURE__ */ React.createElement("button", { className: "pose-link", disabled: isPhoto(pose?.id) || recall || !ready, title: name, onClick: watchPose }, /* @__PURE__ */ React.createElement("strong", null, isPhoto(pose?.id) ? t("Immagine", "Image") : "\u25B6 " + t("Apri video", "Open video")), /* @__PURE__ */ React.createElement("span", null, !ready && !failed ? t("Caricamento posa\u2026", "Loading pose\u2026") : name)), /* @__PURE__ */ React.createElement("button", { onClick: back }, t("Impostazioni", "Settings")), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("div", { "data-mirrored": mirrored, className: monochrome ? "pose-frame monochrome" : "pose-frame" }, /* @__PURE__ */ React.createElement("div", { className: "pose-layer", ref: layer }, [front, backBuffer, review].map((ref, i) => /* @__PURE__ */ React.createElement(
      "video",
      {
        key: i,
        ref,
        muted: true,
        playsInline: true,
        preload: "auto",
        disablePictureInPicture: true,
        "aria-hidden": silhouette || recall || slot !== i || failed || reviewing && !ready
      }
    )), silhouette && ready && !recall && !watch && /* @__PURE__ */ React.createElement(Silhouette, { key: round, ...{ player, offset, invert, t } }), grid && ready && !recall && !watch && /* @__PURE__ */ React.createElement(PoseGrid, { key: round, ...{ player, layout, opacity } })), recall && /* @__PURE__ */ React.createElement("p", { role: "status" }, t("Disegna a memoria", "Draw from memory")), ready && !recall && /* @__PURE__ */ React.createElement("button", { ref: surface2, "data-zoomed": scale > 1, className: "pose-open", "aria-label": (isPhoto(pose.id) ? "Zoom " : t("Riproduci ", "Play ")) + name, onClick: watchPose }), reviewing && !ready && /* @__PURE__ */ React.createElement("p", { role: "status" }, failed ? t("Posa non disponibile", "Pose unavailable") : t("Caricamento posa\u2026", "Loading pose\u2026")), !reviewing && (phase === "error" || slot < 0) && /* @__PURE__ */ React.createElement("p", { role: "status" }, phase === "error" ? t("Nessun file leggibile. Prova un\u2019altra posa o cambia selezione.", "No readable file. Try another pose or change selection.") : t("Caricamento posa\u2026", "Loading pose\u2026"))), /* @__PURE__ */ React.createElement("div", { className: "pose-bar pose-controls" }, missed && !reviewing && phase === "paused" && /* @__PURE__ */ React.createElement("span", { role: "status" }, t("Nuova posa non disponibile. Riprova.", "Next pose unavailable. Try again.")), !reviewing && ready && mode !== "free" && /* @__PURE__ */ React.createElement("b", { className: "practice-stage", role: "status" }, mode === "school" ? done ? t("Sessione completata", "Session complete") : t("Posa", "Pose") + " " + round + " / " + school.length + " \xB7 " + clock(stage.duration) : stage.kind === "observe" ? t("Osserva", "Observe") : recall ? t("Disegna a memoria", "Draw from memory") : t("Confronta", "Compare")), reviewing ? /* @__PURE__ */ React.createElement("button", { onClick: () => visit(live) }, t("Torna alla posa", "Back to pose"), " ", live + 1) : timed && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("time", null, ready ? clock(left) : "\u2013:\u2013\u2013"), /* @__PURE__ */ React.createElement("progress", { value: ready ? left : 0, max: stage.duration }), /* @__PURE__ */ React.createElement("button", { disabled: !ready, onClick: pause }, phase === "paused" ? t("Riprendi", "Resume") : t("Pausa", "Pause"))), soundToggle, /* @__PURE__ */ React.createElement("button", { className: "pose-color", "aria-pressed": monochrome && !silhouette, "aria-keyshortcuts": "B", onClick: toggleColor }, t("Bianco e nero", "Black and white"), " ", /* @__PURE__ */ React.createElement("kbd", null, "B")), /* @__PURE__ */ React.createElement("button", { className: "pose-mask", "aria-pressed": silhouette, "aria-keyshortcuts": "S", onClick: toggleSilhouette }, "Silhouette ", /* @__PURE__ */ React.createElement("kbd", null, "S")), silhouette && /* @__PURE__ */ React.createElement("div", { className: "mask-tools" }, /* @__PURE__ */ React.createElement("label", null, t("Soglia", "Threshold"), " ", /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "range",
        min: "-255",
        max: "255",
        value: offset,
        onChange: (e) => adjust(+e.target.value)
      }
    )), /* @__PURE__ */ React.createElement("button", { "aria-pressed": invert, onClick: () => reverse((v) => !v) }, t("Inverti", "Invert")), /* @__PURE__ */ React.createElement("button", { onClick: () => {
      adjust(0);
      reverse(false);
    } }, "Auto")), /* @__PURE__ */ React.createElement("button", { className: "grid-toggle", "aria-pressed": grid, "aria-keyshortcuts": "G", onClick: toggleGrid }, t("Griglia", "Grid"), " ", /* @__PURE__ */ React.createElement("kbd", null, "G")), grid && /* @__PURE__ */ React.createElement("div", { className: "grid-tools" }, /* @__PURE__ */ React.createElement("select", { "aria-label": t("Tipo di griglia", "Grid layout"), value: layout, onChange: (e) => setLayout(e.target.value) }, ["3", "4", "8"].map((n) => /* @__PURE__ */ React.createElement("option", { key: n, value: n }, n, " \xD7 ", n)), /* @__PURE__ */ React.createElement("option", { value: "squares" }, t("Quadretti", "Squares"))), /* @__PURE__ */ React.createElement("label", null, t("Opacit\xE0", "Opacity"), " ", /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "range",
        min: "10",
        max: "100",
        step: "5",
        value: opacity,
        "aria-valuetext": opacity + "%",
        onChange: (e) => setOpacity(+e.target.value)
      }
    ))), /* @__PURE__ */ React.createElement("button", { "aria-pressed": mirrored, "aria-keyshortcuts": "M", onClick: toggleMirror }, t("Specchio", "Mirror"), " ", /* @__PURE__ */ React.createElement("kbd", null, "M")), ready && !recall && /* @__PURE__ */ React.createElement("div", { className: "pose-zoom", role: "group", "aria-label": "Zoom" }, /* @__PURE__ */ React.createElement("button", { disabled: scale <= 1, "aria-label": t("Riduci", "Zoom out"), onClick: () => zoom.current?.step(0.8) }, "\u2212"), /* @__PURE__ */ React.createElement("button", { title: t("Vista intera (0)", "Fit image (0)"), "aria-label": t("Vista intera", "Fit image"), onClick: () => zoom.current?.reset() }, Math.round(scale * 100), "%"), /* @__PURE__ */ React.createElement("button", { disabled: scale >= 8, "aria-label": t("Ingrandisci", "Zoom in"), onClick: () => zoom.current?.step(1.25) }, "+")), ready && !recall && /* @__PURE__ */ React.createElement(Reference, { key: round, ...{ player, pose, api: api2, t }, pause: () => {
      if (phase === "running") pause();
    } }), /* @__PURE__ */ React.createElement("button", { disabled: recall || cursor < 1 || phase === "loading", onClick: () => visit(cursor - 1) }, "\u2190 ", t("Precedente", "Previous")), done && !reviewing ? /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: back }, t("Nuova sessione", "New session")) : /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: advance }, !reviewing && ready && mode === "memory" && timed ? recall ? t("Confronta", "Compare") : t("Nascondi posa", "Hide pose") : !reviewing && mode === "school" && round === school.length ? t("Concludi", "Finish") : t("Successiva", "Next"), " \u2192")), watch && /* @__PURE__ */ React.createElement("section", { className: "pose-watch" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, watch.name), /* @__PURE__ */ React.createElement("button", { autoFocus: true, onClick: () => setWatch(null) }, "\u2190 ", t("Torna alla posa", "Back to pose"))), String(watch.id).startsWith("blob:") ? /* @__PURE__ */ React.createElement(LocalPlayer, { ...{ watch, t } }) : /* @__PURE__ */ React.createElement(Player, { catalog: true, id: watch.id, startTime: watch.time, t })));
  }
  function Drawing({ Player, initial: initial3, close, api: api2, t }) {
    const [watch, setWatch] = S4(null), [mode, choose] = S4("free");
    const [source, select] = S4(initial3), [duration2, setDuration] = S4("60");
    const [active2, start] = S4(false), [approved, accept] = S4(null);
    const [query, search] = S4(""), [results, list] = S4([]), [failed, fail] = S4(false);
    const [subjects, filter] = S4([]);
    const [sounds, setSounds] = S4(false), [audioFailed, setAudioFailed] = S4(false);
    const [audio] = S4(() => poseAudio(() => {
      setSounds(false);
      setAudioFailed(true);
    }));
    E4(() => () => audio.stop(), [audio]);
    function toggleSound() {
      setSounds(!sounds);
      setAudioFailed(false);
      if (sounds) audio.stop();
      else audio.enable();
    }
    const soundToggle = /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "pose-sound", "aria-pressed": sounds, onClick: toggleSound }, /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, sounds ? "\u{1F514}" : "\u{1F515}"), " ", t("Avvisi sonori", "Sound cues")), audioFailed && /* @__PURE__ */ React.createElement("small", { role: "alert" }, t("Audio non disponibile", "Audio unavailable")));
    const label = t("Modalit\xE0 Disegnatore", "Drawing mode");
    E4(() => {
      if (!query.trim() || active2) return;
      let alive = true;
      const timer2 = setTimeout(async () => {
        try {
          const rows = await api2("list", { view: "videos", search: query.trim() });
          if (alive) list(rows.filter((r) => r.available === "1" && ["online", "scanning"].includes(r.status)));
        } catch {
          if (alive) fail(true);
        }
      }, 200);
      return () => {
        alive = false;
        clearTimeout(timer2);
      };
    }, [query, active2]);
    const sources = (id) => source?.choices ? source.choices(id) : source ? [source] : api2("poses", { id, subjects: subjects.map((row) => row.id) });
    function settings() {
      start(false);
      accept(null);
    }
    E4(() => () => source?.choices && source.close(), [source]);
    function pick(video) {
      if (video) filter([]);
      select(video);
      search("");
      list([]);
      fail(false);
    }
    return /* @__PURE__ */ React.createElement(Modal, { label, close: watch ? () => setWatch(null) : close }, active2 && mode === "school" && !approved ? /* @__PURE__ */ React.createElement(Preview, { ...{ sources, t, close }, back: settings, start: accept }) : active2 ? /* @__PURE__ */ React.createElement(Session, { ...{ audio, soundToggle, sources, approved }, watch, setWatch, Player, mode, seconds: +duration2, api: api2, t, close, back: settings }) : /* @__PURE__ */ React.createElement("div", { className: "drawing-setup" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, label), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("p", null, t("Ogni posa mostra una foto o un fotogramma casuale. Il timer parte quando l\u2019immagine \xE8 pronta.", "Each pose shows a photo or a random frame. The timer starts when the image is ready.")), /* @__PURE__ */ React.createElement("div", { className: "practice-modes" }, [
      ["free", t("Libera", "Free")],
      ["school", t("Scuola di disegno", "Drawing school")],
      ["memory", t("Memoria", "Memory")]
    ].map(([key, title]) => /* @__PURE__ */ React.createElement("button", { key, "aria-pressed": mode === key, onClick: () => choose(key) }, title))), mode === "school" ? /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("b", null, t("18 pose in 35 minuti", "18 poses in 35 minutes")), /* @__PURE__ */ React.createElement("br", null), "10 \xD7 0:30 \xB7 5 \xD7 2:00 \xB7 2 \xD7 5:00 \xB7 1 \xD7 10:00") : mode === "memory" ? /* @__PURE__ */ React.createElement("p", null, t("Osserva per 15 secondi, poi disegna a memoria per 60 secondi. Confronta il disegno con la posa e passa alla successiva quando vuoi.", "Observe for 15 seconds, then draw from memory for 60 seconds. Compare with the original and continue when ready.")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, t("Secondi per posa", "Seconds per pose"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "1", max: "86400", step: "1", value: duration2, onChange: (e) => setDuration(e.target.value) })), /* @__PURE__ */ React.createElement("div", { className: "shot-row presets" }, [15, 30, 60, 120, 300, 600].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, onClick: () => setDuration(String(n)), "aria-pressed": n === +duration2 }, clock(n))))), /* @__PURE__ */ React.createElement("div", { className: "shot-row sound-setting" }, soundToggle, /* @__PURE__ */ React.createElement("span", null, t("Un tono a 5 secondi dalla fine, due al cambio.", "One tone with 5 seconds left, two at the change."))), /* @__PURE__ */ React.createElement(LocalPicker, { ...{ pick, t, source } }), !source && /* @__PURE__ */ React.createElement(PoseSubjects, { api: api2, t, selected: subjects, change: filter }), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("b", null, source ? source.name : t("Video casuale a ogni posa", "Random video for each pose")), source && /* @__PURE__ */ React.createElement("button", { onClick: () => pick(null) }, "\xD7 ", t("Usa video casuali", "Use random videos"))), !source?.choices && (subjects.length > 0 ? /* @__PURE__ */ React.createElement("p", null, t("Azzera il filtro per scegliere un singolo video.", "Clear the filter to choose a single video.")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, t("Usa sempre lo stesso video (facoltativo)", "Use one video throughout (optional)"), /* @__PURE__ */ React.createElement("input", { type: "search", value: query, placeholder: t("Cerca nel catalogo\u2026", "Search catalog\u2026"), onChange: (e) => {
      search(e.target.value);
      list([]);
      fail(false);
    } })), query.trim() && /* @__PURE__ */ React.createElement("div", { className: "pose-results" }, results.map((r) => /* @__PURE__ */ React.createElement("button", { key: r.id, onClick: () => pick(r) }, r.name, " \xB7 ", r.subject)), failed ? t("Ricerca non riuscita", "Search failed") : !results.length && t("Nessun video disponibile", "No available videos")))), /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: mode === "free" && (!Number.isInteger(+duration2) || +duration2 < 1 || +duration2 > 86400), onClick: () => start(true) }, mode === "school" ? t("Anteprima delle 18 pose", "Preview 18 poses") : t("Inizia", "Start"), " \u2192")));
  }

  // app.tsx
  var { useState: S5, useEffect: E5 } = React;
  var names = { home: ["Home", "Home"], explore: ["Esplora", "Explore"], roulette: ["Roulette", "Roulette"], wall: ["Video Wall", "Video Wall"], videos: ["Tutti i video", "All videos"], subjects: ["Soggetti", "Subjects"], tags: ["Tag", "Tags"], likes: ["Preferiti", "Favorites"], moments: ["Momenti", "Moments"], dislikes: ["Non mi piace", "Disliked"], libraries: ["Librerie", "Libraries"] };
  var paths = {
    wall: "M2 3H10V11H2ZM14 3H22V11H14ZM2 15H10V21H2ZM14 15H22V21H14Z",
    roulette: "M3 6H6C11 6 13 18 18 18H22M18 14L22 18L18 22M3 18H6C11 18 13 6 18 6H22M18 2L22 6L18 10",
    moments: "M6 3H18V21L12 17L6 21Z M10 7L14 10L10 13Z",
    explore: "M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2Z M16 8L13 13L8 16L11 11Z",
    home: "M3 11 12 3 21 11V21H15V14H9V21H3Z",
    videos: "M2 5H22V19H2Z M10 9L15 12 10 15Z",
    subjects: "M16 8A4 4 0 1 1 8 8A4 4 0 1 1 16 8 M4 21Q4 14 12 14T20 21",
    tags: "M3 3H12L22 13 13 22 3 12Z M8 8h.1",
    likes: "M12 21 3 12C-2 5 7 0 12 7C17 0 26 5 21 12Z",
    dislikes: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M6 6L18 18",
    libraries: "M3 16 6 4H18L21 16V20H3Z M3 14H21 M16 17H17",
    privacy: "M2 12Q12 -3 22 12Q12 27 2 12 M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12 M3 3L21 21",
    search: "M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10 M15 15L21 21",
    menu: "M3 6H21 M3 12H21 M3 18H21"
  };
  function I({ n }) {
    return /* @__PURE__ */ React.createElement("svg", { "aria-hidden": "true", width: "21", height: "21", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinejoin: "round", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("path", { d: paths[n] }));
  }
  function Brand() {
    return /* @__PURE__ */ React.createElement("strong", null, /* @__PURE__ */ React.createElement("img", { src: "vault.svg", alt: "" }), "VICE", /* @__PURE__ */ React.createElement("span", null, "VAULT"));
  }
  async function api(action, body = {}) {
    const r = await fetch("/api/" + action, { keepalive: action === "progress", method: "POST", headers: { "Content-Type": "application/json", "X-Vault": "1" }, body: JSON.stringify(body) });
    if (!r.ok) throw Error(String(r.status));
    return r.json();
  }
  function size(n) {
    let b = +n, i = 0;
    while (b >= 1024 && i < 4) {
      i++;
      b /= 1024;
    }
    return b.toFixed(i ? 1 : 0) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][i];
  }
  var initial2 = { view: "home", page: 0, search: "", tag: "", subject: "", cover: "", library: "", sort: "" };
  function SubjectCover({ id }) {
    const [failed, setFailed] = S5(false);
    return /* @__PURE__ */ React.createElement("span", { className: "subject-cover" }, failed ? /* @__PURE__ */ React.createElement(I, { n: "subjects" }) : /* @__PURE__ */ React.createElement("img", { src: "/api/cover?id=" + id, alt: "", loading: "lazy", decoding: "async", onError: () => setFailed(true) }));
  }
  function timestamp(seconds2) {
    const n = Math.floor(seconds2), pad = (v) => String(v).padStart(2, "0");
    return (n >= 3600 ? Math.floor(n / 3600) + ":" : "") + pad(Math.floor(n / 60) % 60) + ":" + pad(n % 60);
  }
  function Timeline({ player, src, duration: duration2, position, t }) {
    const [hover, setHover] = S5(null), [ready, show] = S5(false);
    const preview = React.useRef(null);
    const target = hover === null ? null : Math.min(hover * duration2, Math.max(0, duration2 - 0.05));
    E5(() => {
      const video = preview.current;
      if (!video || target === null) return;
      const timer2 = setTimeout(() => {
        if (!video.src) video.src = src;
        if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - target) < 0.01) {
          show(true);
          return;
        }
        if (video.readyState >= 1) video.currentTime = target;
      }, 65);
      return () => clearTimeout(timer2);
    }, [target, src]);
    E5(() => {
      const video = preview.current;
      return () => {
        video.removeAttribute("src");
        video.load();
      };
    }, []);
    function inspect(e) {
      if (!duration2 || e.pointerType === "touch") return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      setHover(ratio);
      if (Math.abs(preview.current.currentTime - ratio * duration2) > 0.2) show(false);
    }
    function rendered(e) {
      const v = e.currentTarget;
      if (target !== null && !v.seeking && Math.abs(v.currentTime - target) < 0.2) show(true);
    }
    const leave = () => {
      setHover(null);
      show(false);
    };
    return /* @__PURE__ */ React.createElement("div", { className: "timeline" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "range",
        min: "0",
        max: duration2,
        step: "any",
        value: position,
        disabled: !duration2,
        "aria-label": t("Posizione video", "Video position"),
        "aria-valuetext": timestamp(position),
        onPointerMove: inspect,
        onPointerLeave: leave,
        onPointerCancel: leave,
        onChange: (e) => {
          player.current.currentTime = +e.target.value;
        }
      }
    ), /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "frame-tip",
        hidden: hover === null,
        "aria-hidden": "true",
        style: { left: "clamp(min(50%, 96px), " + (hover || 0) * 100 + "%, max(50%, 100% - 96px))" }
      },
      /* @__PURE__ */ React.createElement(
        "video",
        {
          ref: preview,
          muted: true,
          playsInline: true,
          preload: "auto",
          hidden: !ready,
          onLoadedMetadata: (e) => {
            if (target !== null) e.currentTarget.currentTime = target;
          },
          onSeeked: rendered,
          onLoadedData: rendered,
          onError: () => show(false)
        }
      ),
      /* @__PURE__ */ React.createElement("time", null, timestamp(target || 0))
    ));
  }
  function VideoPlayer({ id, t, startTime = 0, catalog = false, startShots = false, close = void 0, rotation = null, startMuted = false }) {
    const [shots, enable] = S5(startShots);
    const [failed, setFailed] = S5(false), [playing, play] = S5(false), [duration2, length] = S5(0), [position, seek] = S5(0);
    const [volume, level] = S5(1), [muted, mute] = S5(startMuted), [full, expand] = S5(false);
    const local = React.useRef(null), box = React.useRef(null);
    const player = rotation?.player || local;
    usePlayback(player, id, api, !!rotation && !rotation.held);
    const src = (catalog ? "/api/source?id=" : "/api/play?id=") + id;
    React.useLayoutEffect(() => {
      if (startMuted) player.current.muted = true;
      if (catalog && !startShots && !rotation) {
        player.current.play().catch((e) => {
          if (!["AbortError", "NotAllowedError"].includes(e.name)) setFailed(true);
        });
      }
    }, [catalog, startShots, startTime]);
    const custom = window.matchMedia("(any-hover: hover)").matches;
    E5(() => {
      const video = player.current;
      const changed = () => expand(document.fullscreenElement === box.current);
      document.addEventListener("fullscreenchange", changed);
      return () => {
        document.removeEventListener("fullscreenchange", changed);
        if (!rotation) {
          video.pause();
          video.removeAttribute("src");
          video.load();
        }
      };
    }, []);
    function toggle() {
      const v = player.current;
      if (v.paused) v.play().catch((e) => {
        if (e.name !== "AbortError" && !rotation) setFailed(true);
      });
      else v.pause();
    }
    function fullscreen() {
      if (full) document.exitFullscreen();
      else if (document.fullscreenEnabled) box.current.requestFullscreen();
      else player.current.webkitEnterFullscreen?.();
    }
    const burstButton = React.useRef(null);
    const canCapture = !failed && (!rotation || rotation.ready && rotation.held);
    function photograph() {
      const video = player.current;
      video.pause();
      const at = video.currentTime;
      if (document.fullscreenElement === box.current) document.exitFullscreen();
      enable({ at });
    }
    E5(() => {
      if (!canCapture || !duration2) return;
      const shortcut = (e) => {
        if (e.key.toLowerCase() !== "f" || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.target.closest?.("input:not([type=range]),textarea,select,[contenteditable]")) return;
        const dialogs = document.querySelectorAll("dialog[open]");
        if (dialogs.length && !dialogs[dialogs.length - 1].contains(box.current)) return;
        e.preventDefault();
        if (shots) {
          if (document.fullscreenElement === box.current) document.exitFullscreen();
          burstButton.current?.click();
        } else photograph();
      };
      window.addEventListener("keydown", shortcut);
      return () => window.removeEventListener("keydown", shortcut);
    }, [shots, canCapture, duration2]);
    const action = playing ? t("Pausa", "Pause") : t("Riproduci", "Play");
    const audio = muted || !volume ? t("Attiva audio", "Unmute") : t("Disattiva audio", "Mute");
    return /* @__PURE__ */ React.createElement("div", { className: "daily-player", ref: box }, rotation && !shots && rotation.controls, /* @__PURE__ */ React.createElement(
      "video",
      {
        ref: player,
        hidden: rotation && !rotation.ready,
        src: rotation ? void 0 : src,
        controls: !custom,
        playsInline: true,
        preload: rotation ? "auto" : "metadata",
        onClick: custom ? toggle : void 0,
        onDoubleClick: custom ? fullscreen : void 0,
        onPlay: () => play(true),
        onPause: () => play(false),
        onDurationChange: (e) => length(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
        onTimeUpdate: (e) => seek(e.currentTarget.currentTime),
        onVolumeChange: (e) => {
          level(e.currentTarget.volume);
          mute(e.currentTarget.muted);
        },
        onError: () => {
          if (!rotation) setFailed(true);
        },
        onLoadedMetadata: (e) => {
          const video = e.currentTarget;
          if (startTime > 0) video.currentTime = startTime;
          setFailed(false);
        },
        "aria-label": catalog ? "Video" : t("Video del giorno", "Video of the day")
      }
    ), custom && (!rotation || rotation.ready) && /* @__PURE__ */ React.createElement("div", { className: "play-controls" }, /* @__PURE__ */ React.createElement(Timeline, { player, src, duration: duration2, position, t }), /* @__PURE__ */ React.createElement("button", { title: action, "aria-label": action, onClick: toggle }, playing ? "\u2161" : "\u25B6"), /* @__PURE__ */ React.createElement("time", null, timestamp(position), " / ", timestamp(duration2)), /* @__PURE__ */ React.createElement("button", { title: audio, "aria-label": audio, onClick: () => {
      const v = player.current;
      if (!v.volume) {
        v.volume = 1;
        v.muted = false;
      } else v.muted = !v.muted;
    } }, muted || !volume ? "\u{1F507}" : "\u{1F50A}"), /* @__PURE__ */ React.createElement(
      "input",
      {
        "aria-label": t("Volume", "Volume"),
        type: "range",
        min: "0",
        max: "1",
        step: ".01",
        value: muted ? 0 : volume,
        onChange: (e) => {
          player.current.volume = +e.target.value;
          player.current.muted = false;
        }
      }
    ), /* @__PURE__ */ React.createElement("button", { "aria-label": full ? t("Esci da schermo intero", "Exit fullscreen") : t("Schermo intero", "Fullscreen"), onClick: fullscreen }, "\u26F6")), !failed && (!rotation || rotation.ready) && (shots ? /* @__PURE__ */ React.createElement(Shots, { burstButton, initialBurst: shots.at, src, duration: duration2, player, t, close: close || (() => enable(false)) }) : /* @__PURE__ */ React.createElement("div", { className: "player-actions" }, /* @__PURE__ */ React.createElement(SaveMoment, { player, id, api, t, timestamp }), canCapture && /* @__PURE__ */ React.createElement("button", { className: "capture", disabled: !duration2, "aria-keyshortcuts": "F", onClick: photograph }, "\u25A3 ", t("Fotografo", "Photographer"), " ", /* @__PURE__ */ React.createElement("kbd", null, "F")), canCapture && /* @__PURE__ */ React.createElement("button", { className: "capture open-shots", onClick: () => enable(true) }, "\u25A3 ", t("Modalit\xE0 Scatti", "Frame capture")))), failed && /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("File non disponibile o formato non supportato dal browser. Prova un altro video.", "File unavailable or unsupported by your browser. Try another video.")));
  }
  function driveKey(libraries) {
    return libraries.map((l) => l.id + "-" + l.status).join(",");
  }
  function canPlay(video) {
    return video.available === "1" && ["online", "scanning"].includes(video.status);
  }
  function App() {
    const [drawing, draw] = S5(null);
    const [studio, inspect] = S5(null);
    function poses(source = null) {
      document.querySelectorAll(".daily-player>video").forEach((v2) => v2.pause());
      toggle(false);
      draw({ source });
    }
    function openStudio(video, startShots = false) {
      document.querySelectorAll(".daily-player>video").forEach((v2) => v2.pause());
      inspect({ ...video, startShots });
    }
    const [lang, setLang] = S5(localStorage.lang === "en" ? 1 : 0), t = (it, en) => lang ? en : it;
    const [privacy, hide] = S5(localStorage.privacy === "1"), [menu, toggle] = S5(false), [state, set] = S5(null), [err, error] = S5(""), [q, query] = S5(initial2), [rows, items] = S5([]), [rev, reload] = S5(0);
    const libs = state?.libraries || [], drives = driveKey(libs);
    const offline = libs.filter((l) => l.status === "offline");
    const subjectOffline = offline.some((l) => l.id === q.library);
    const [daily, setDaily] = S5(null), [changing, setChanging] = S5(false);
    async function shuffle() {
      setChanging(true);
      try {
        await act("shuffle");
      } finally {
        setChanging(false);
      }
    }
    E5(() => {
      if (privacy || q.view !== "home" || state?.busy) return;
      let alive = true, timer2;
      async function loadDaily() {
        const midnight = /* @__PURE__ */ new Date();
        midnight.setHours(24, 0, 0, 0);
        timer2 = setTimeout(loadDaily, midnight.getTime() - Date.now() + 100);
        try {
          const pick = await api("daily");
          if (alive) setDaily(pick);
        } catch (e) {
          if (alive) fail(e);
        }
      }
      loadDaily();
      return () => {
        alive = false;
        clearTimeout(timer2);
      };
    }, [q.view, privacy, rev, state?.busy, drives]);
    E5(() => {
      const failed = () => error(t("Salvataggio della cronologia non riuscito.", "Could not save playback history."));
      window.addEventListener("playback-error", failed);
      return () => window.removeEventListener("playback-error", failed);
    }, [lang]);
    const refresh = () => reload((n) => n + 1);
    function go(view, extra = {}) {
      inspect(null);
      query({ ...initial2, view, ...extra });
      items([]);
      toggle(false);
      error("");
    }
    const update = (patch) => query({ ...q, page: 0, ...patch });
    function fail(e) {
      error(t("Operazione non riuscita. Controlla i dati o riprova tra poco.", "Request failed. Check your input or retry shortly."));
    }
    async function act(action, body = {}) {
      try {
        error("");
        await api(action, body);
        refresh();
        if (action === "history" || action === "clearHistory") channel.current?.postMessage("history");
      } catch (e) {
        fail(e);
      }
    }
    const channel = React.useRef(null);
    E5(() => {
      if (!window.BroadcastChannel) return;
      const updates = new BroadcastChannel("vicevault-settings");
      channel.current = updates;
      updates.onmessage = (event) => {
        if (event.data === "history") refresh();
      };
      return () => updates.close();
    }, []);
    E5(() => {
      const key = (e) => {
        if (e.altKey && e.code === "KeyP") {
          e.preventDefault();
          inspect(null);
          draw(null);
          hide((v2) => !v2);
        }
      };
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    }, []);
    E5(() => {
      document.documentElement.lang = lang ? "en" : "it";
      localStorage.lang = lang ? "en" : "it";
    }, [lang]);
    E5(() => {
      let alive = true, timer2;
      async function sync() {
        try {
          const s = await api("state");
          if (!alive) return;
          set(s);
          if (s.busy) timer2 = setTimeout(sync, 1e3);
        } catch (e) {
          if (alive) fail(e);
        }
      }
      sync();
      return () => {
        alive = false;
        clearTimeout(timer2);
      };
    }, [rev]);
    E5(() => {
      if (privacy || !drives || state.busy) return;
      let alive = true, pending = false;
      async function check() {
        if (document.hidden || pending) return;
        pending = true;
        try {
          const current = await api("drives");
          if (alive && driveKey(current) !== drives) refresh();
        } catch {
        } finally {
          pending = false;
        }
      }
      const timer2 = setInterval(check, 1e4);
      document.addEventListener("visibilitychange", check);
      return () => {
        alive = false;
        clearInterval(timer2);
        document.removeEventListener("visibilitychange", check);
      };
    }, [privacy, drives, state?.busy]);
    E5(() => {
      if (q.view !== "moments") return;
      window.addEventListener("moment-saved", refresh);
      return () => window.removeEventListener("moment-saved", refresh);
    }, [q.view]);
    E5(() => {
      if (privacy || q.view === "wall" || q.view === "roulette" || q.view === "explore" || q.view === "libraries") return;
      let alive = true;
      const id = setTimeout(() => api("list", q).then((data) => {
        if (!alive) return;
        if (!data.length && q.page > 0) update({ page: 0 });
        items(data);
      }).catch((e) => {
        if (alive) fail(e);
      }), 150);
      return () => {
        alive = false;
        clearTimeout(id);
      };
    }, [q, rev, privacy, state?.busy]);
    const language = /* @__PURE__ */ React.createElement("button", { onClick: () => setLang(1 - lang) }, lang ? "IT" : "EN");
    const alert = err && /* @__PURE__ */ React.createElement("p", { role: "alert" }, err);
    const v = q.view, stats = state?.stats;
    if (privacy) return /* @__PURE__ */ React.createElement("main", { className: "privacy" }, /* @__PURE__ */ React.createElement("section", null, /* @__PURE__ */ React.createElement(Brand, null), /* @__PURE__ */ React.createElement("h1", null, "Privacy Mode"), /* @__PURE__ */ React.createElement("p", null, t("Protezione visiva. Il catalogo resta accessibile.", "Visual protection. The catalog remains accessible.")), /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => hide(false) }, t("Mostra catalogo", "Show catalog"), " \xB7 Alt P")));
    const manage = /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => go("libraries") }, /* @__PURE__ */ React.createElement(I, { n: "libraries" }), t("Gestisci librerie", "Manage libraries"));
    return /* @__PURE__ */ React.createElement(History.Provider, { value: state?.history }, /* @__PURE__ */ React.createElement("div", { className: "shell" }, drawing && /* @__PURE__ */ React.createElement(Drawing, { Player: VideoPlayer, initial: drawing.source, close: () => draw(null), api, t }), studio && /* @__PURE__ */ React.createElement(Modal, { label: studio.name, close: () => inspect(null) }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, studio.name), /* @__PURE__ */ React.createElement("button", { onClick: () => inspect(null) }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement(VideoPlayer, { key: studio.id, id: studio.id, t, catalog: true, startMuted: studio.startMuted, startTime: studio.time, startShots: studio.startShots, close: studio.startShots ? () => inspect(null) : void 0 })), /* @__PURE__ */ React.createElement("aside", { className: menu ? "open" : "" }, /* @__PURE__ */ React.createElement(Brand, null), /* @__PURE__ */ React.createElement("small", null, t("CATALOGO", "CATALOG")), Object.keys(names).map((n) => /* @__PURE__ */ React.createElement(React.Fragment, { key: n }, n === "likes" && /* @__PURE__ */ React.createElement("small", null, t("PERSONALE", "PERSONAL")), /* @__PURE__ */ React.createElement("button", { className: v === n ? "on" : "", onClick: () => go(n) }, /* @__PURE__ */ React.createElement(I, { n }), names[n][lang]))), /* @__PURE__ */ React.createElement("button", { onClick: () => poses() }, "\u270E ", t("Disegnatore", "Drawing mode")), /* @__PURE__ */ React.createElement("footer", null, "\u25CF LOCAL ONLY", /* @__PURE__ */ React.createElement("br", null), "127.0.0.1")), /* @__PURE__ */ React.createElement("main", null, /* @__PURE__ */ React.createElement("header", null, /* @__PURE__ */ React.createElement("button", { className: "mobile", "aria-label": "Menu", onClick: () => toggle(!menu) }, /* @__PURE__ */ React.createElement(I, { n: "menu" })), /* @__PURE__ */ React.createElement("label", { className: "search" }, /* @__PURE__ */ React.createElement(I, { n: "search" }), /* @__PURE__ */ React.createElement("input", { type: "search", value: q.search, placeholder: t("Cerca video, soggetti, tag\u2026", "Search videos, subjects, tags\u2026"), onChange: (e) => {
      const search = e.target.value;
      if (v === "home" || v === "wall" || v === "roulette" || v === "explore" || v === "libraries") go("videos", { search });
      else update({ search });
    } })), language, /* @__PURE__ */ React.createElement("button", { title: "Privacy Mode \xB7 Alt P", "aria-label": "Privacy Mode", onClick: () => hide(true) }, /* @__PURE__ */ React.createElement(I, { n: "privacy" }))), /* @__PURE__ */ React.createElement("article", null, alert, state?.busy && /* @__PURE__ */ React.createElement("p", { role: "status" }, t("Scansione in corso\u2026", "Scanning\u2026")), !!offline.length && v !== "libraries" && /* @__PURE__ */ React.createElement("div", { className: "drive-notice", role: "status" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, t("Disco scollegato o non riconosciuto", "Drive disconnected or unrecognized")), /* @__PURE__ */ React.createElement("span", null, t("Video e soggetti nascosti finch\xE9 la libreria non torna disponibile.", "Videos and subjects are hidden until the library is available again.")), offline.map((l) => /* @__PURE__ */ React.createElement("small", { key: l.id }, l.path))), /* @__PURE__ */ React.createElement("button", { onClick: () => go("libraries") }, /* @__PURE__ */ React.createElement(I, { n: "libraries" }), t("Librerie", "Libraries"))), v === "home" && /* @__PURE__ */ React.createElement("section", { className: "hero" }, /* @__PURE__ */ React.createElement("div", { className: "dial" }, /* @__PURE__ */ React.createElement("img", { src: "vault.svg", alt: "" })), /* @__PURE__ */ React.createElement("small", null, "VICEVAULT \xA0 / \xA0 01"), /* @__PURE__ */ React.createElement("h1", null, t("Il tuo archivio", "Your archive"), /* @__PURE__ */ React.createElement("em", null, ".")), /* @__PURE__ */ React.createElement("p", null, stats?.total || 0, " video \xB7 ", size(stats?.bytes || "0"), " \xB7 ", stats?.likes || 0, " ", t("preferiti", "favorites")), manage), v === "home" && daily && /* @__PURE__ */ React.createElement("section", { className: "line daily", "aria-live": "polite" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("small", null, t("Video del giorno", "Video of the day")), /* @__PURE__ */ React.createElement("h2", null, daily.name), /* @__PURE__ */ React.createElement("span", null, daily.subject || t("Senza soggetto", "Unassigned"), " \xB7 ", size(daily.bytes))), /* @__PURE__ */ React.createElement("button", { onClick: () => poses(daily) }, "\u270E ", t("Disegnatore", "Drawing mode")), daily.another && /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: changing || state?.busy, onClick: shuffle }, "\u21BB ", t("Mostra un altro", "Show another")), !studio && /* @__PURE__ */ React.createElement(VideoPlayer, { key: daily.id, id: daily.id, t })), v === "home" && /* @__PURE__ */ React.createElement(Discover, { api, t, open: openStudio, go, history: state?.history, rev: rev + "-" + drives, busy: state?.busy, timestamp, Cover: SubjectCover }), q.subject && q.cover && !subjectOffline && /* @__PURE__ */ React.createElement(SubjectProfile, { key: q.cover, id: q.cover, name: q.subject, t }), /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("h2", null, v === "home" ? t("Aggiunti di recente", "Recently added") : q.tag || (subjectOffline ? t("Soggetto non disponibile", "Subject unavailable") : q.subject && q.cover ? t("Video", "Videos") : q.subject) || names[v][lang]), v === "home" ? /* @__PURE__ */ React.createElement("button", { onClick: () => go("videos") }, t("Vedi tutti", "View all"), " \u2192") : ["videos", "likes", "dislikes"].includes(v) && /* @__PURE__ */ React.createElement("select", { "aria-label": "Sort", value: q.sort, onChange: (e) => update({ sort: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "" }, t("Recenti", "Recent")), /* @__PURE__ */ React.createElement("option", { value: "name" }, "A \u2013 Z"), /* @__PURE__ */ React.createElement("option", { value: "size" }, t("Dimensione", "Size")), /* @__PURE__ */ React.createElement("option", { value: "mtime" }, t("Modifica", "Modified")))), (q.subject || q.tag) && /* @__PURE__ */ React.createElement("button", { onClick: () => go("videos") }, "\xD7 ", t("Rimuovi filtro", "Clear filter")), v === "wall" ? /* @__PURE__ */ React.createElement(VideoWall, { api, t, open: openStudio, suspended: !!drawing || !!studio, manage }) : v === "roulette" ? /* @__PURE__ */ React.createElement(Roulette, { suspended: !!drawing, Player: VideoPlayer, api, t, manage }) : v === "explore" ? /* @__PURE__ */ React.createElement(Explore, { api, open: openStudio, t, timestamp, paused: !!studio || !!drawing, manage }) : v === "libraries" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(HistorySettings, { history: state?.history, t, act }), /* @__PURE__ */ React.createElement(CompatibilityPanel, { api, t, libs, busy: state?.busy }), /* @__PURE__ */ React.createElement("section", { className: "box" }, /* @__PURE__ */ React.createElement("h3", null, t("Directory autorizzate", "Authorized directories")), /* @__PURE__ */ React.createElement("p", null, t("Indica le directory all\u2019avvio. Esempio", "Specify directories at startup. Example")), /* @__PURE__ */ React.createElement("code", null, './start.sh "/mnt/disco1/video"'), state?.allowed.filter((path) => !libs.some((l) => l.path === path)).map((path) => /* @__PURE__ */ React.createElement("div", { key: path, className: "line" }, /* @__PURE__ */ React.createElement("b", null, path), /* @__PURE__ */ React.createElement("button", { disabled: state.busy, className: "hot", onClick: () => act("add", { path }) }, "+ ", t("Aggiungi", "Add"))))), libs.map((l) => /* @__PURE__ */ React.createElement("section", { key: l.id, className: "box" }, /* @__PURE__ */ React.createElement("h3", null, l.path), /* @__PURE__ */ React.createElement("p", null, l.total, " video \xB7 ", l.status === "offline" ? t("Disco scollegato o non riconosciuto", "Drive disconnected or unrecognized") : l.status), /* @__PURE__ */ React.createElement("div", { className: "line" }, l.status === "offline" && /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: state.busy, onClick: () => confirm(t("Confermi che \xE8 la stessa libreria? I file con lo stesso percorso erediteranno tag e preferenze.", "Confirm this is the same library. Files at matching paths will inherit tags and ratings.") + "\n" + l.path) && act("reconnect", { id: l.id, path: l.path }) }, t("Ricollega", "Reconnect")), /* @__PURE__ */ React.createElement("button", { disabled: state.busy, onClick: () => act("scan", { id: l.id }) }, t("Riscansiona", "Rescan")), /* @__PURE__ */ React.createElement("button", { disabled: state.busy, onClick: () => confirm(t("Rimuovere libreria, preferenze e momenti dal catalogo? I file restano sul disco.", "Remove library, preferences and saved moments from catalog? Files stay on disk.")) && act("remove", { id: l.id }) }, t("Rimuovi dal catalogo", "Remove from catalog"))), /* @__PURE__ */ React.createElement(Migration, { api, t, lib: l, targets: state.allowed.filter((path) => !libs.some((other) => other.path === path)), busy: state.busy, refresh }))), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", defaultChecked: localStorage.privacy === "1", onChange: (e) => localStorage.privacy = e.target.checked ? "1" : "0" }), " Privacy Mode ", t("all\u2019apertura", "at startup"))) : /* @__PURE__ */ React.createElement(React.Fragment, null, !rows.length && /* @__PURE__ */ React.createElement("section", { className: "empty" }, /* @__PURE__ */ React.createElement(I, { n: "videos" }), /* @__PURE__ */ React.createElement("h3", null, v === "moments" && !q.search ? t("Usa \u2605 Salva momento nel lettore per ritrovare qui le tue scene.", "Use \u2605 Save moment in the player to find your scenes here.") : libs.length ? t("Nessun risultato", "No results") : t("La cassaforte \xE8 vuota", "The vault is empty")), !libs.length && manage), v === "moments" ? /* @__PURE__ */ React.createElement(
      Moments,
      {
        rows,
        t,
        canPlay,
        open: openStudio,
        timestamp,
        paused: !!studio || !!drawing,
        remove: async (row) => {
          if (!confirm(t("Rimuovere il momento salvato?", "Remove this saved moment?"))) return;
          try {
            await api("removeMoment", { id: row.moment });
            if (rows.length === 1 && q.page > 0) update({ page: q.page - 1 });
            else refresh();
          } catch (e) {
            fail(e);
          }
        }
      }
    ) : /* @__PURE__ */ React.createElement("div", { className: "grid" }, rows.slice(0, v === "home" ? 8 : 36).map((r, i) => v === "tags" || v === "subjects" ? /* @__PURE__ */ React.createElement("button", { key: i, className: "group", onClick: () => go("videos", v === "tags" ? { tag: r.name } : { subject: r.name, library: r.library, cover: r.cover }) }, v === "subjects" ? /* @__PURE__ */ React.createElement(SubjectCover, { key: r.cover, id: r.cover }) : /* @__PURE__ */ React.createElement(I, { n: v }), /* @__PURE__ */ React.createElement("b", null, r.name), " ", r.total, /* @__PURE__ */ React.createElement("small", null, r.path)) : /* @__PURE__ */ React.createElement("section", { className: "card", key: [r.library, r.id, r.mtime].join("/") }, /* @__PURE__ */ React.createElement("button", { className: "card-play", disabled: !canPlay(r), "aria-label": t("Riproduci ", "Play ") + r.name, title: r.name, onClick: () => openStudio(r) }, /* @__PURE__ */ React.createElement("span", { className: "cover c" + +r.id % 4 }, /* @__PURE__ */ React.createElement(I, { n: "videos" }), canPlay(r) && /* @__PURE__ */ React.createElement(CardPreview, { cacheKey: [r.library, r.id, r.mtime].join("/"), id: r.id, paused: !!studio || !!drawing }), /* @__PURE__ */ React.createElement("small", null, canPlay(r) ? r.name.split(".").pop() : "OFFLINE", " \xB7 ", size(r.bytes))), /* @__PURE__ */ React.createElement("span", { className: "card-title" }, r.name)), /* @__PURE__ */ React.createElement("p", null, r.subject || t("Senza soggetto", "Unassigned")), /* @__PURE__ */ React.createElement("button", { className: "capture", disabled: !canPlay(r), onClick: () => openStudio(r, true) }, "\u25A3 ", t("Modalit\xE0 Scatti", "Frame capture")), /* @__PURE__ */ React.createElement("button", { className: "capture", disabled: !canPlay(r), onClick: () => poses(r) }, "\u270E ", t("Disegnatore", "Drawing mode")), /* @__PURE__ */ React.createElement("div", { className: "actions" }, [1, -1].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, className: +r.rating === n ? "on" : "", title: names[n === 1 ? "likes" : "dislikes"][lang], onClick: () => act("rate", { id: r.id, rating: +r.rating === n ? 0 : n }) }, /* @__PURE__ */ React.createElement(I, { n: n === 1 ? "likes" : "dislikes" }))), /* @__PURE__ */ React.createElement("button", { title: "Tag", onClick: () => {
      const s = prompt(t("Tag manuali separati da virgole", "Comma-separated manual tags"), r.manual);
      if (s !== null) act("tags", { id: r.id, tags: s.split(",") });
    } }, /* @__PURE__ */ React.createElement(I, { n: "tags" }), " +")), [r.manual, r.auto].map((s, k) => s && s.split(",").map((tag) => /* @__PURE__ */ React.createElement("button", { className: "tag t" + k, key: k + tag, onClick: () => go("videos", { tag }) }, k ? "#" : "+", tag)))))), v !== "home" && (q.page > 0 || rows.length > 36) && /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("button", { disabled: !q.page, onClick: () => update({ page: q.page - 1 }) }, "\u2190"), q.page + 1, /* @__PURE__ */ React.createElement("button", { disabled: rows.length <= 36, onClick: () => update({ page: q.page + 1 }) }, "\u2192")))))));
  }
  ReactDOM.render(/* @__PURE__ */ React.createElement(App, null), document.getElementById("root"));
})();
