(() => {
  // frames.ts
  var limit = 120;
  function seconds(value) {
    const parts = value.trim().split(":");
    if (parts.length > 3 || parts.some((s, i) => !/^\d+$/.test(s) || i > 0 && +s >= 60)) return NaN;
    return parts.reduce((total, x) => total * 60 + Number(x), 0);
  }
  function plan(mode, duration, from, to, count, step, manual) {
    if (!Number.isFinite(duration) || duration <= 0) return [];
    if (mode === "manual") {
      const times = manual.split(/[,;\n]/).map(seconds);
      return times.length <= limit && times.every((x) => x >= 0 && x < duration) ? times : [];
    }
    const a = seconds(from), b = to.trim() ? seconds(to) : duration;
    if (!(a >= 0 && a < b && b <= duration)) return [];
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
        clearTimeout(timer);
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
      const timer = setTimeout(fail, 2e4);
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
    const scale = Math.min(1, 4096 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = surface(width, height);
    let frame;
    if (!direct && typeof createImageBitmap === "function") {
      try {
        frame = await createImageBitmap(video);
      } catch {
      }
    }
    try {
      ctx.drawImage(frame || video, 0, 0, width, height);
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
      const ratio = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.max(1, Math.round(video.videoWidth * ratio)), h = Math.max(1, Math.round(video.videoHeight * ratio));
      const ctx = surface(w, h);
      let score = -1;
      for (const time of times) {
        await seek(time);
        ctx.drawImage(video, 0, 0, w, h);
        const value = detail(ctx.getImageData(0, 0, w, h).data, w, h);
        if (value > score) {
          best = time;
          score = value;
        }
      }
    }
    await seek(best);
    return best;
  }
  async function loadPose(video, sources, signal) {
    for (const source of sources) {
      signal.throwIfAborted();
      try {
        const url = "/api/source?id=" + source.id;
        if (video.getAttribute("src") !== url || video.error || video.readyState < 2 || video.seeking) {
          const ready = waitVideo(video, "loadedmetadata", signal);
          video.src = url;
          await ready;
        }
        if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) continue;
        const time = Math.random() * Math.max(0, video.duration - 0.05);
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
  function poseQueue(videos, sources, show, status) {
    let active = -1, previous = "", pending = null, waiting = false, closed = false;
    function prepare() {
      const slot = active === 0 ? 1 : 0;
      const controller = new AbortController();
      const task = { slot, controller, result: null, failed: false };
      pending = task;
      async function load() {
        try {
          const choices = await sources(previous);
          controller.signal.throwIfAborted();
          task.result = await loadPose(videos[slot], choices, controller.signal);
        } catch {
          if (controller.signal.aborted) return;
          task.failed = true;
        }
        if (waiting && pending === task) present();
      }
      load();
    }
    function present() {
      const task = pending;
      pending = null;
      waiting = false;
      if (task.failed) {
        status("error");
        return;
      }
      active = task.slot;
      previous = task.result.id;
      show(active, task.result);
      if (!closed) prepare();
    }
    function next() {
      if (closed) return;
      if (waiting) {
        pending.controller.abort();
        pending = null;
      }
      if (!pending) prepare();
      if (pending.result || pending.failed) present();
      else {
        waiting = true;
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

  // shots.tsx
  var { useState: S, useEffect: E, useRef: R } = React;
  function stamp(time) {
    return [Math.floor(time / 3600), Math.floor(time / 60) % 60, Math.floor(time) % 60].map((n) => String(n).padStart(2, "0")).join(":");
  }
  function Modal({ children, close, label, keys = void 0 }) {
    const ref = R(null);
    E(() => {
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
  function Shots({ player, src, duration, t, close }) {
    const [sharp, preferSharp] = S(true);
    const [mode, choose] = S("random"), [count, quantity] = S("12"), [step, interval] = S("30");
    const [from, start] = S("00:00:00"), [to, end] = S(""), [manual, times] = S("");
    const [frames, set] = S([]), [index, open] = S(-1), [error, warn] = S("");
    const [progress, report] = S(null), [saving, save] = S(false);
    const urls = R(/* @__PURE__ */ new Set()), job = R(null), life = R(new AbortController());
    E(() => () => {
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
    async function generate(now = false) {
      if (job.current || saving) return;
      const schedule = now ? [player.current.currentTime] : plan(mode, duration, from, to, +count, +step, manual);
      warn("");
      if (!schedule.length || now && frames.length >= limit) {
        warn(t("Controlla i tempi e la quantit\xE0. Massimo 120 scatti.", "Check times and count. Maximum 120 shots."));
        return;
      }
      const controller = new AbortController();
      job.current = controller;
      const signal = controller.signal;
      const video = now ? player.current : document.createElement("video");
      report({ done: 0, total: schedule.length });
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
        const a = seconds(from), b = to.trim() ? seconds(to) : duration;
        for (const [i, requested] of schedule.entries()) {
          signal.throwIfAborted();
          const low = a + i * (b - a) / schedule.length;
          const high = a + (i + 1) * (b - a) / schedule.length;
          const options = mode === "random" && sharp && !now ? candidates(requested, low, high) : [requested];
          const time = now ? requested : await seekShot(video, options, signal);
          const blob = first || await snapshot(video);
          signal.throwIfAborted();
          if (!now && i === 0) {
            open(-1);
            frames.forEach((f) => release(f.url));
            set([]);
          }
          const frame = { url: keep(blob), blob, time, selected: false };
          set((list) => [...list, frame]);
          report({ done: i + 1, total: schedule.length });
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
        if (!life.current.signal.aborted) report(null);
      }
    }
    const selected = frames.filter((f) => f.selected);
    async function download() {
      save(true);
      warn("");
      try {
        const files = selected.map((f, i) => ({ blob: f.blob, name: "ViceVault-" + (i + 1) + "-" + stamp(f.time).replaceAll(":", "-") + ".jpg" }));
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
    return /* @__PURE__ */ React.createElement("section", { className: "shots" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, t("Modalit\xE0 Scatti", "Frame capture")), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("p", null, t("Galleria temporanea. Chiudendo la modalit\xE0 o cambiando video perderai gli scatti non scaricati.", "Temporary gallery. Closing this mode or changing video clears unsaved shots.")), /* @__PURE__ */ React.createElement("fieldset", { disabled: busy }, /* @__PURE__ */ React.createElement("label", null, t("Modalit\xE0", "Mode"), /* @__PURE__ */ React.createElement("select", { value: mode, onChange: (e) => choose(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "random" }, t("Casuale", "Random")), /* @__PURE__ */ React.createElement("option", { value: "interval" }, t("Intervallo", "Interval")), /* @__PURE__ */ React.createElement("option", { value: "manual" }, t("Manuale", "Manual")))), mode === "random" && /* @__PURE__ */ React.createElement("label", null, t("Numero foto", "Count"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "1", max: limit, value: count, onChange: (e) => quantity(e.target.value) })), mode === "interval" && /* @__PURE__ */ React.createElement("label", null, t("Ogni (secondi)", "Every (seconds)"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "1", value: step, onChange: (e) => interval(e.target.value) })), mode === "manual" ? /* @__PURE__ */ React.createElement("label", { className: "shot-times" }, t("Minutaggi separati da virgole", "Comma-separated timestamps"), /* @__PURE__ */ React.createElement("input", { value: manual, placeholder: "00:05, 01:25, 01:10:30", onChange: (e) => times(e.target.value) })) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, t("Da", "From"), /* @__PURE__ */ React.createElement("input", { value: from, placeholder: "00:00:00", onChange: (e) => start(e.target.value) })), /* @__PURE__ */ React.createElement("label", null, t("A", "To"), /* @__PURE__ */ React.createElement("input", { value: to, placeholder: stamp(duration), onChange: (e) => end(e.target.value) })))), mode === "random" && /* @__PURE__ */ React.createElement("div", { className: "shot-row presets" }, [12, 24, 48, 96].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, disabled: busy, "aria-pressed": +count === n, onClick: () => quantity(String(n)) }, n)), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: sharp, disabled: busy, onChange: (e) => preferSharp(e.target.checked) }), t("Preferisci fotogrammi nitidi (pi\xF9 lento)", "Prefer sharper frames (slower)"))), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, progress ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("progress", { value: progress.done, max: progress.total }), /* @__PURE__ */ React.createElement("span", { role: "status" }, progress.done, " / ", progress.total), /* @__PURE__ */ React.createElement("button", { onClick: () => job.current?.abort() }, t("Interrompi", "Stop"))) : /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: saving || !duration, onClick: () => generate() }, frames.length ? t("Rigenera e sostituisci", "Regenerate and replace") : t("Genera scatti", "Generate shots")), /* @__PURE__ */ React.createElement("button", { disabled: busy || !duration, onClick: () => generate(true) }, "+ ", t("Scatta ora", "Capture now"))), error && /* @__PURE__ */ React.createElement("p", { role: "alert" }, error), !!frames.length && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("b", null, frames.length, " ", t("scatti", "shots")), /* @__PURE__ */ React.createElement("button", { onClick: () => set((list) => list.map((f) => ({ ...f, selected: selected.length !== frames.length }))) }, selected.length === frames.length ? t("Deseleziona tutti", "Clear selection") : t("Seleziona tutti", "Select all")), /* @__PURE__ */ React.createElement("button", { disabled: busy || !selected.length, onClick: download }, "\u2193 ", t("Scarica", "Download"), " (", selected.length, ")")), /* @__PURE__ */ React.createElement("div", { className: "shot-grid" }, frames.map((f, i) => /* @__PURE__ */ React.createElement("div", { key: f.url }, /* @__PURE__ */ React.createElement("button", { className: "shot-image", disabled: !!progress && progress.done === 0, onClick: () => open(i) }, /* @__PURE__ */ React.createElement("img", { loading: "lazy", src: f.url, alt: stamp(f.time) })), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { onClick: () => jump(f) }, "\u25B6 ", stamp(f.time)), select(f), /* @__PURE__ */ React.createElement("button", { "aria-label": t("Elimina", "Delete"), onClick: () => remove(f) }, "\xD7")))))), current && /* @__PURE__ */ React.createElement(Modal, { label: stamp(current.time), close: () => open(-1), keys: (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }
    } }, /* @__PURE__ */ React.createElement("img", { className: "shot-large", src: current.url, alt: stamp(current.time) }), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("button", { onClick: () => move(-1), "aria-label": t("Precedente", "Previous") }, "\u2190"), /* @__PURE__ */ React.createElement("button", { onClick: () => jump(current) }, "\u25B6 ", stamp(current.time)), select(current), /* @__PURE__ */ React.createElement("button", { onClick: () => move(1), "aria-label": t("Successivo", "Next") }, "\u2192"), /* @__PURE__ */ React.createElement("button", { onClick: () => open(-1) }, "\xD7 ", t("Chiudi", "Close")))));
  }

  // drawing.tsx
  var { useState: S2, useEffect: E2, useRef: R2 } = React;
  var clock = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  function Session({ watch, setWatch, Player, source, seconds: seconds2, api: api2, t, back, close }) {
    const front = R2(null), backBuffer = R2(null), queue = R2(void 0);
    const remaining = R2(seconds2 * 1e3), deadline = R2(0);
    const [pose, setPose] = S2({ round: 0, slot: -1, name: "", id: "" });
    const { round, slot, name } = pose;
    const [phase, setPhase] = S2("loading"), [left, display] = S2(seconds2);
    const next = () => queue.current?.next();
    E2(() => {
      queue.current = poseQueue(
        [front.current, backBuffer.current],
        (id) => source ? [source] : api2("poses", { id }),
        (slot2, current) => {
          remaining.current = seconds2 * 1e3;
          display(seconds2);
          setPose((old) => ({ round: old.round + 1, slot: slot2, name: current.name, id: current.id }));
          setPhase(document.hidden ? "paused" : "running");
        },
        setPhase
      );
      next();
      return () => queue.current.close();
    }, []);
    const ready = phase === "running" || phase === "paused";
    E2(() => {
      if (phase !== "running") return;
      deadline.current = performance.now() + remaining.current;
      const hidden = () => {
        if (document.hidden) pause();
      };
      document.addEventListener("visibilitychange", hidden);
      const timer = setInterval(() => {
        const ms = deadline.current - performance.now();
        if (ms <= 0) {
          clearInterval(timer);
          next();
        } else display(Math.ceil(ms / 1e3));
      }, 100);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", hidden);
      };
    }, [phase, round]);
    function pause() {
      if (phase === "running") remaining.current = Math.max(0, deadline.current - performance.now());
      setPhase(phase === "running" ? "paused" : "running");
    }
    function watchPose() {
      if (phase === "running") pause();
      setWatch({ time: (slot === 0 ? front : backBuffer).current.currentTime, id: pose.id, name });
    }
    E2(() => {
      if (watch) return;
      const key = (e) => {
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.code === "Space" && ready && e.target.tagName !== "BUTTON") {
          e.preventDefault();
          pause();
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          next();
        }
      };
      window.addEventListener("keydown", key);
      return () => window.removeEventListener("keydown", key);
    }, [phase, watch]);
    return /* @__PURE__ */ React.createElement("div", { className: watch ? "drawing watching" : "drawing" }, /* @__PURE__ */ React.createElement("div", { className: "pose-bar" }, /* @__PURE__ */ React.createElement("b", null, t("Posa", "Pose"), " ", round || 1), /* @__PURE__ */ React.createElement("button", { className: "pose-link", disabled: !ready, title: name, onClick: watchPose }, /* @__PURE__ */ React.createElement("strong", null, "\u25B6 ", t("Apri video", "Open video")), /* @__PURE__ */ React.createElement("span", null, phase === "loading" ? t("Caricamento posa\u2026", "Loading pose\u2026") : name)), /* @__PURE__ */ React.createElement("button", { onClick: back }, t("Impostazioni", "Settings")), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("div", { className: "pose-frame" }, [front, backBuffer].map((ref, i) => /* @__PURE__ */ React.createElement(
      "video",
      {
        key: i,
        ref,
        muted: true,
        playsInline: true,
        preload: "auto",
        disablePictureInPicture: true,
        "aria-hidden": slot !== i || phase === "error"
      }
    )), ready && /* @__PURE__ */ React.createElement("button", { className: "pose-open", "aria-label": t("Riproduci ", "Play ") + name, onClick: watchPose }), (phase === "error" || slot < 0) && /* @__PURE__ */ React.createElement("p", { role: "status" }, phase === "error" ? t("Nessun video riproducibile trovato. Prova un\u2019altra posa o cambia video.", "No playable video found. Try another pose or change video.") : t("Caricamento posa\u2026", "Loading pose\u2026"))), /* @__PURE__ */ React.createElement("div", { className: "pose-bar" }, /* @__PURE__ */ React.createElement("time", null, ready ? clock(left) : "\u2013:\u2013\u2013"), /* @__PURE__ */ React.createElement("progress", { value: ready ? left : 0, max: seconds2 }), /* @__PURE__ */ React.createElement("button", { disabled: !ready, onClick: pause }, phase === "paused" ? t("Riprendi", "Resume") : t("Pausa", "Pause")), /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: next }, t("Successiva", "Next"), " \u2192")), watch && /* @__PURE__ */ React.createElement("section", { className: "pose-watch" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, watch.name), /* @__PURE__ */ React.createElement("button", { autoFocus: true, onClick: () => setWatch(null) }, "\u2190 ", t("Torna alla posa", "Back to pose"))), /* @__PURE__ */ React.createElement(Player, { catalog: true, id: watch.id, startTime: watch.time, t })));
  }
  function Drawing({ Player, initial: initial2, close, api: api2, t }) {
    const [watch, setWatch] = S2(null);
    const [source, select] = S2(initial2), [duration, setDuration] = S2("60"), [active, start] = S2(false);
    const [query, search] = S2(""), [results, list] = S2([]), [failed, fail] = S2(false);
    const label = t("Modalit\xE0 Disegnatore", "Drawing mode");
    E2(() => {
      if (!query.trim() || active) return;
      let alive = true;
      const timer = setTimeout(async () => {
        try {
          const rows = await api2("list", { view: "videos", search: query.trim() });
          if (alive) list(rows.filter((r) => r.available === "1" && ["online", "scanning"].includes(r.status)));
        } catch {
          if (alive) fail(true);
        }
      }, 200);
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }, [query, active]);
    function pick(video) {
      select(video);
      search("");
      list([]);
      fail(false);
    }
    return /* @__PURE__ */ React.createElement(Modal, { label, close: watch ? () => setWatch(null) : close }, active ? /* @__PURE__ */ React.createElement(Session, { watch, setWatch, Player, source, seconds: +duration, api: api2, t, close, back: () => start(false) }) : /* @__PURE__ */ React.createElement("div", { className: "drawing-setup" }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, label), /* @__PURE__ */ React.createElement("button", { onClick: close }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement("p", null, t("Ogni posa mostra un fotogramma casuale. Il timer parte quando l\u2019immagine \xE8 pronta.", "Each pose shows a random frame. The timer starts when the image is ready.")), /* @__PURE__ */ React.createElement("label", null, t("Secondi per posa", "Seconds per pose"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "1", max: "86400", step: "1", value: duration, onChange: (e) => setDuration(e.target.value) })), /* @__PURE__ */ React.createElement("div", { className: "shot-row presets" }, [15, 30, 60, 120, 300, 600].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, onClick: () => setDuration(String(n)), "aria-pressed": n === +duration }, clock(n)))), /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("b", null, source ? source.name : t("Video casuale a ogni posa", "Random video for each pose")), source && /* @__PURE__ */ React.createElement("button", { onClick: () => pick(null) }, "\xD7 ", t("Usa video casuali", "Use random videos"))), /* @__PURE__ */ React.createElement("label", null, t("Usa sempre lo stesso video (facoltativo)", "Use one video throughout (optional)"), /* @__PURE__ */ React.createElement("input", { type: "search", value: query, placeholder: t("Cerca nel catalogo\u2026", "Search catalog\u2026"), onChange: (e) => {
      search(e.target.value);
      list([]);
      fail(false);
    } })), query.trim() && /* @__PURE__ */ React.createElement("div", { className: "pose-results" }, results.map((r) => /* @__PURE__ */ React.createElement("button", { key: r.id, onClick: () => pick(r) }, r.name, " \xB7 ", r.subject)), failed ? t("Ricerca non riuscita", "Search failed") : !results.length && t("Nessun video disponibile", "No available videos")), /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: !Number.isInteger(+duration) || +duration < 1 || +duration > 86400, onClick: () => start(true) }, t("Inizia", "Start"), " \u2192")));
  }

  // app.tsx
  var { useState: S3, useEffect: E3 } = React;
  var names = { home: ["Home", "Home"], videos: ["Tutti i video", "All videos"], subjects: ["Soggetti", "Subjects"], tags: ["Tag", "Tags"], likes: ["Preferiti", "Favorites"], dislikes: ["Non mi piace", "Disliked"], libraries: ["Librerie", "Libraries"] };
  var paths = {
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
    const r = await fetch("/api/" + action, { method: "POST", headers: { "Content-Type": "application/json", "X-Vault": "1" }, body: JSON.stringify(body) });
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
  var initial = { view: "home", page: 0, search: "", tag: "", subject: "", library: "", sort: "" };
  function SubjectCover({ id }) {
    const [failed, setFailed] = S3(false);
    return /* @__PURE__ */ React.createElement("span", { className: "subject-cover" }, failed ? /* @__PURE__ */ React.createElement(I, { n: "subjects" }) : /* @__PURE__ */ React.createElement("img", { src: "/api/cover?id=" + id, alt: "", loading: "lazy", decoding: "async", onError: () => setFailed(true) }));
  }
  function timestamp(seconds2) {
    const n = Math.floor(seconds2), pad = (v) => String(v).padStart(2, "0");
    return (n >= 3600 ? Math.floor(n / 3600) + ":" : "") + pad(Math.floor(n / 60) % 60) + ":" + pad(n % 60);
  }
  function Timeline({ player, src, duration, position, t }) {
    const [hover, setHover] = S3(null), [ready, show] = S3(false);
    const preview = React.useRef(null);
    const target = hover === null ? null : Math.min(hover * duration, Math.max(0, duration - 0.05));
    E3(() => {
      const video = preview.current;
      if (!video || target === null) return;
      const timer = setTimeout(() => {
        if (!video.src) video.src = src;
        if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - target) < 0.01) {
          show(true);
          return;
        }
        if (video.readyState >= 1) video.currentTime = target;
      }, 65);
      return () => clearTimeout(timer);
    }, [target, src]);
    E3(() => {
      const video = preview.current;
      return () => {
        video.removeAttribute("src");
        video.load();
      };
    }, []);
    function inspect(e) {
      if (!duration || e.pointerType === "touch") return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      setHover(ratio);
      if (Math.abs(preview.current.currentTime - ratio * duration) > 0.2) show(false);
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
        max: duration,
        step: "any",
        value: position,
        disabled: !duration,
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
  function VideoPlayer({ id, t, startTime = 0, catalog = false, startShots = false, close = void 0 }) {
    const [shots, enable] = S3(startShots);
    const [failed, setFailed] = S3(false), [playing, play] = S3(false), [duration, length] = S3(0), [position, seek] = S3(0);
    const [volume, level] = S3(1), [muted, mute] = S3(false), [full, expand] = S3(false);
    const player = React.useRef(null), box = React.useRef(null);
    const src = (catalog ? "/api/source?id=" : "/api/play?id=") + id;
    React.useLayoutEffect(() => {
      if (catalog && !startShots) {
        player.current.play().catch((e) => {
          if (!["AbortError", "NotAllowedError"].includes(e.name)) setFailed(true);
        });
      }
    }, [catalog, startShots, startTime]);
    const custom = window.matchMedia("(any-hover: hover)").matches;
    E3(() => {
      const video = player.current;
      const changed = () => expand(document.fullscreenElement === box.current);
      document.addEventListener("fullscreenchange", changed);
      return () => {
        document.removeEventListener("fullscreenchange", changed);
        video.pause();
        video.removeAttribute("src");
        video.load();
      };
    }, []);
    function toggle() {
      const v = player.current;
      if (v.paused) v.play().catch((e) => {
        if (e.name !== "AbortError") setFailed(true);
      });
      else v.pause();
    }
    function fullscreen() {
      if (full) document.exitFullscreen();
      else if (document.fullscreenEnabled) box.current.requestFullscreen();
      else player.current.webkitEnterFullscreen?.();
    }
    const action = playing ? t("Pausa", "Pause") : t("Riproduci", "Play");
    const audio = muted || !volume ? t("Attiva audio", "Unmute") : t("Disattiva audio", "Mute");
    return /* @__PURE__ */ React.createElement("div", { className: "daily-player", ref: box }, /* @__PURE__ */ React.createElement(
      "video",
      {
        ref: player,
        src,
        controls: !custom,
        playsInline: true,
        preload: "metadata",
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
        onError: () => setFailed(true),
        onLoadedMetadata: (e) => {
          const video = e.currentTarget;
          if (startTime > 0) video.currentTime = startTime;
          setFailed(false);
        },
        "aria-label": catalog ? "Video" : t("Video del giorno", "Video of the day")
      }
    ), custom && /* @__PURE__ */ React.createElement("div", { className: "play-controls" }, /* @__PURE__ */ React.createElement(Timeline, { player, src, duration, position, t }), /* @__PURE__ */ React.createElement("button", { title: action, "aria-label": action, onClick: toggle }, playing ? "\u2161" : "\u25B6"), /* @__PURE__ */ React.createElement("time", null, timestamp(position), " / ", timestamp(duration)), /* @__PURE__ */ React.createElement("button", { title: audio, "aria-label": audio, onClick: () => {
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
    ), /* @__PURE__ */ React.createElement("button", { "aria-label": full ? t("Esci da schermo intero", "Exit fullscreen") : t("Schermo intero", "Fullscreen"), onClick: fullscreen }, "\u26F6")), !failed && (shots ? /* @__PURE__ */ React.createElement(Shots, { src, duration, player, t, close: close || (() => enable(false)) }) : /* @__PURE__ */ React.createElement("button", { className: "capture", onClick: () => enable(true) }, "\u25A3 ", t("Modalit\xE0 Scatti", "Frame capture"))), failed && /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("File non disponibile o formato non supportato dal browser. Prova un altro video.", "File unavailable or unsupported by your browser. Try another video.")));
  }
  function canPlay(video) {
    return video.available === "1" && ["online", "scanning"].includes(video.status);
  }
  function App() {
    const [drawing, draw] = S3(null);
    const [studio, inspect] = S3(null);
    function poses(source = null) {
      document.querySelectorAll(".daily-player>video").forEach((v2) => v2.pause());
      toggle(false);
      draw({ source });
    }
    function openStudio(video, startShots = false) {
      document.querySelectorAll(".daily-player>video").forEach((v2) => v2.pause());
      inspect({ ...video, startShots });
    }
    const [lang, setLang] = S3(localStorage.lang === "en" ? 1 : 0), t = (it, en) => lang ? en : it;
    const [privacy, hide] = S3(localStorage.privacy === "1"), [menu, toggle] = S3(false), [state, set] = S3(null), [err, error] = S3(""), [q, query] = S3(initial), [rows, items] = S3([]), [rev, reload] = S3(0);
    const [daily, setDaily] = S3(null), [changing, setChanging] = S3(false);
    async function shuffle() {
      setChanging(true);
      try {
        await act("shuffle");
      } finally {
        setChanging(false);
      }
    }
    E3(() => {
      if (privacy || q.view !== "home" || state?.busy) return;
      let alive = true, timer;
      async function loadDaily() {
        const midnight = /* @__PURE__ */ new Date();
        midnight.setHours(24, 0, 0, 0);
        timer = setTimeout(loadDaily, midnight.getTime() - Date.now() + 100);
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
        clearTimeout(timer);
      };
    }, [q.view, privacy, rev, state?.busy]);
    const refresh = () => reload((n) => n + 1);
    function go(view, extra = {}) {
      inspect(null);
      query({ ...initial, view, ...extra });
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
      } catch (e) {
        fail(e);
      }
    }
    E3(() => {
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
    E3(() => {
      document.documentElement.lang = lang ? "en" : "it";
      localStorage.lang = lang ? "en" : "it";
    }, [lang]);
    E3(() => {
      let alive = true, timer;
      async function sync() {
        try {
          const s = await api("state");
          if (!alive) return;
          set(s);
          if (s.busy) timer = setTimeout(sync, 1e3);
        } catch (e) {
          if (alive) fail(e);
        }
      }
      sync();
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }, [rev]);
    E3(() => {
      if (privacy || q.view === "libraries") return;
      let alive = true;
      const id = setTimeout(() => api("list", q).then((data) => {
        if (alive) items(data);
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
    const v = q.view, libs = state?.libraries || [], stats = state?.stats;
    if (privacy) return /* @__PURE__ */ React.createElement("main", { className: "privacy" }, /* @__PURE__ */ React.createElement("section", null, /* @__PURE__ */ React.createElement(Brand, null), /* @__PURE__ */ React.createElement("h1", null, "Privacy Mode"), /* @__PURE__ */ React.createElement("p", null, t("Protezione visiva. Il catalogo resta accessibile.", "Visual protection. The catalog remains accessible.")), /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => hide(false) }, t("Mostra catalogo", "Show catalog"), " \xB7 Alt P")));
    const manage = /* @__PURE__ */ React.createElement("button", { className: "hot", onClick: () => go("libraries") }, /* @__PURE__ */ React.createElement(I, { n: "libraries" }), t("Gestisci librerie", "Manage libraries"));
    return /* @__PURE__ */ React.createElement("div", { className: "shell" }, drawing && /* @__PURE__ */ React.createElement(Drawing, { Player: VideoPlayer, initial: drawing.source, close: () => draw(null), api, t }), studio && /* @__PURE__ */ React.createElement(Modal, { label: studio.name, close: () => inspect(null) }, /* @__PURE__ */ React.createElement("div", { className: "shot-row" }, /* @__PURE__ */ React.createElement("h3", null, studio.name), /* @__PURE__ */ React.createElement("button", { onClick: () => inspect(null) }, "\xD7 ", t("Chiudi", "Close"))), /* @__PURE__ */ React.createElement(VideoPlayer, { key: studio.id, id: studio.id, t, catalog: true, startShots: studio.startShots, close: studio.startShots ? () => inspect(null) : void 0 })), /* @__PURE__ */ React.createElement("aside", { className: menu ? "open" : "" }, /* @__PURE__ */ React.createElement(Brand, null), /* @__PURE__ */ React.createElement("small", null, t("ESPLORA", "EXPLORE")), Object.keys(names).map((n, i) => /* @__PURE__ */ React.createElement(React.Fragment, { key: n }, i === 4 && /* @__PURE__ */ React.createElement("small", null, t("PERSONALE", "PERSONAL")), /* @__PURE__ */ React.createElement("button", { className: v === n ? "on" : "", onClick: () => go(n) }, /* @__PURE__ */ React.createElement(I, { n }), names[n][lang]))), /* @__PURE__ */ React.createElement("button", { onClick: () => poses() }, "\u270E ", t("Disegnatore", "Drawing mode")), /* @__PURE__ */ React.createElement("footer", null, "\u25CF LOCAL ONLY", /* @__PURE__ */ React.createElement("br", null), "127.0.0.1")), /* @__PURE__ */ React.createElement("main", null, /* @__PURE__ */ React.createElement("header", null, /* @__PURE__ */ React.createElement("button", { className: "mobile", "aria-label": "Menu", onClick: () => toggle(!menu) }, /* @__PURE__ */ React.createElement(I, { n: "menu" })), /* @__PURE__ */ React.createElement("label", { className: "search" }, /* @__PURE__ */ React.createElement(I, { n: "search" }), /* @__PURE__ */ React.createElement("input", { type: "search", value: q.search, placeholder: t("Cerca video, soggetti, tag\u2026", "Search videos, subjects, tags\u2026"), onChange: (e) => {
      const search = e.target.value;
      if (v === "home" || v === "libraries") go("videos", { search });
      else update({ search });
    } })), language, /* @__PURE__ */ React.createElement("button", { title: "Privacy Mode \xB7 Alt P", "aria-label": "Privacy Mode", onClick: () => hide(true) }, /* @__PURE__ */ React.createElement(I, { n: "privacy" }))), /* @__PURE__ */ React.createElement("article", null, alert, state?.busy && /* @__PURE__ */ React.createElement("p", { role: "status" }, t("Scansione in corso\u2026", "Scanning\u2026")), v === "home" && /* @__PURE__ */ React.createElement("section", { className: "hero" }, /* @__PURE__ */ React.createElement("div", { className: "dial" }, /* @__PURE__ */ React.createElement("img", { src: "vault.svg", alt: "" })), /* @__PURE__ */ React.createElement("small", null, "VICEVAULT \xA0 / \xA0 01"), /* @__PURE__ */ React.createElement("h1", null, t("Il tuo archivio", "Your archive"), /* @__PURE__ */ React.createElement("em", null, ".")), /* @__PURE__ */ React.createElement("p", null, stats?.total || 0, " video \xB7 ", size(stats?.bytes || "0"), " \xB7 ", stats?.likes || 0, " ", t("preferiti", "favorites")), manage), v === "home" && daily && /* @__PURE__ */ React.createElement("section", { className: "line daily", "aria-live": "polite" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("small", null, t("Video del giorno", "Video of the day")), /* @__PURE__ */ React.createElement("h2", null, daily.name), /* @__PURE__ */ React.createElement("span", null, daily.subject || t("Senza soggetto", "Unassigned"), " \xB7 ", size(daily.bytes))), /* @__PURE__ */ React.createElement("button", { onClick: () => poses(daily) }, "\u270E ", t("Disegnatore", "Drawing mode")), daily.another && /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: changing || state?.busy, onClick: shuffle }, "\u21BB ", t("Mostra un altro", "Show another")), !studio && /* @__PURE__ */ React.createElement(VideoPlayer, { key: daily.id, id: daily.id, t })), /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("h2", null, v === "home" ? t("Aggiunti di recente", "Recently added") : q.tag || q.subject || names[v][lang]), v === "home" ? /* @__PURE__ */ React.createElement("button", { onClick: () => go("videos") }, t("Vedi tutti", "View all"), " \u2192") : ["videos", "likes", "dislikes"].includes(v) && /* @__PURE__ */ React.createElement("select", { "aria-label": "Sort", value: q.sort, onChange: (e) => update({ sort: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "" }, t("Recenti", "Recent")), /* @__PURE__ */ React.createElement("option", { value: "name" }, "A \u2013 Z"), /* @__PURE__ */ React.createElement("option", { value: "size" }, t("Dimensione", "Size")), /* @__PURE__ */ React.createElement("option", { value: "mtime" }, t("Modifica", "Modified")))), (q.subject || q.tag) && /* @__PURE__ */ React.createElement("button", { onClick: () => go("videos") }, "\xD7 ", t("Rimuovi filtro", "Clear filter")), v === "libraries" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("section", { className: "box" }, /* @__PURE__ */ React.createElement("h3", null, t("Directory autorizzate", "Authorized directories")), /* @__PURE__ */ React.createElement("p", null, t("Indica le directory all\u2019avvio. Esempio", "Specify directories at startup. Example")), /* @__PURE__ */ React.createElement("code", null, './start.sh "/mnt/disco1/video"'), state?.allowed.filter((path) => !libs.some((l) => l.path === path)).map((path) => /* @__PURE__ */ React.createElement("div", { key: path, className: "line" }, /* @__PURE__ */ React.createElement("b", null, path), /* @__PURE__ */ React.createElement("button", { disabled: state.busy, className: "hot", onClick: () => act("add", { path }) }, "+ ", t("Aggiungi", "Add"))))), libs.map((l) => /* @__PURE__ */ React.createElement("section", { key: l.id, className: "box" }, /* @__PURE__ */ React.createElement("h3", null, l.path), /* @__PURE__ */ React.createElement("p", null, l.total, " video \xB7 ", l.status), /* @__PURE__ */ React.createElement("div", { className: "line" }, l.status === "offline" && /* @__PURE__ */ React.createElement("button", { className: "hot", disabled: state.busy, onClick: () => confirm(t("Confermi che \xE8 la stessa libreria? I file con lo stesso percorso erediteranno tag e preferenze.", "Confirm this is the same library. Files at matching paths will inherit tags and ratings.") + "\n" + l.path) && act("reconnect", { id: l.id, path: l.path }) }, t("Ricollega", "Reconnect")), /* @__PURE__ */ React.createElement("button", { disabled: state.busy, onClick: () => act("scan", { id: l.id }) }, t("Riscansiona", "Rescan")), /* @__PURE__ */ React.createElement("button", { disabled: state.busy, onClick: () => confirm(t("Rimuovere libreria e preferenze dal catalogo? I file restano sul disco.", "Remove library and preferences from catalog? Files stay on disk.")) && act("remove", { id: l.id }) }, t("Rimuovi dal catalogo", "Remove from catalog"))))), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", defaultChecked: localStorage.privacy === "1", onChange: (e) => localStorage.privacy = e.target.checked ? "1" : "0" }), " Privacy Mode ", t("all\u2019apertura", "at startup"))) : /* @__PURE__ */ React.createElement(React.Fragment, null, !rows.length && /* @__PURE__ */ React.createElement("section", { className: "empty" }, /* @__PURE__ */ React.createElement(I, { n: "videos" }), /* @__PURE__ */ React.createElement("h3", null, libs.length ? t("Nessun risultato", "No results") : t("La cassaforte \xE8 vuota", "The vault is empty")), !libs.length && manage), /* @__PURE__ */ React.createElement("div", { className: "grid" }, rows.slice(0, v === "home" ? 8 : 36).map((r, i) => v === "tags" || v === "subjects" ? /* @__PURE__ */ React.createElement("button", { key: i, className: "group", onClick: () => go("videos", v === "tags" ? { tag: r.name } : { subject: r.name, library: r.library }) }, v === "subjects" ? /* @__PURE__ */ React.createElement(SubjectCover, { key: r.cover, id: r.cover }) : /* @__PURE__ */ React.createElement(I, { n: v }), /* @__PURE__ */ React.createElement("b", null, r.name), " ", r.total, /* @__PURE__ */ React.createElement("small", null, r.path)) : /* @__PURE__ */ React.createElement("section", { className: "card", key: r.id }, /* @__PURE__ */ React.createElement("button", { className: "card-play", disabled: !canPlay(r), "aria-label": t("Riproduci ", "Play ") + r.name, title: r.name, onClick: () => openStudio(r) }, /* @__PURE__ */ React.createElement("span", { className: "cover c" + +r.id % 4 }, /* @__PURE__ */ React.createElement(I, { n: "videos" }), /* @__PURE__ */ React.createElement("small", null, canPlay(r) ? r.name.split(".").pop() : "OFFLINE", " \xB7 ", size(r.bytes))), /* @__PURE__ */ React.createElement("span", { className: "card-title" }, r.name)), /* @__PURE__ */ React.createElement("p", null, r.subject || t("Senza soggetto", "Unassigned")), /* @__PURE__ */ React.createElement("button", { className: "capture", disabled: !canPlay(r), onClick: () => openStudio(r, true) }, "\u25A3 ", t("Modalit\xE0 Scatti", "Frame capture")), /* @__PURE__ */ React.createElement("button", { className: "capture", disabled: !canPlay(r), onClick: () => poses(r) }, "\u270E ", t("Disegnatore", "Drawing mode")), /* @__PURE__ */ React.createElement("div", { className: "actions" }, [1, -1].map((n) => /* @__PURE__ */ React.createElement("button", { key: n, className: +r.rating === n ? "on" : "", title: names[n === 1 ? "likes" : "dislikes"][lang], onClick: () => act("rate", { id: r.id, rating: +r.rating === n ? 0 : n }) }, /* @__PURE__ */ React.createElement(I, { n: n === 1 ? "likes" : "dislikes" }))), /* @__PURE__ */ React.createElement("button", { title: "Tag", onClick: () => {
      const s = prompt(t("Tag manuali separati da virgole", "Comma-separated manual tags"), r.manual);
      if (s !== null) act("tags", { id: r.id, tags: s.split(",") });
    } }, /* @__PURE__ */ React.createElement(I, { n: "tags" }), " +")), [r.manual, r.auto].map((s, k) => s && s.split(",").map((tag) => /* @__PURE__ */ React.createElement("button", { className: "tag t" + k, key: k + tag, onClick: () => go("videos", { tag }) }, k ? "#" : "+", tag)))))), v !== "home" && (q.page > 0 || rows.length > 36) && /* @__PURE__ */ React.createElement("div", { className: "line" }, /* @__PURE__ */ React.createElement("button", { disabled: !q.page, onClick: () => update({ page: q.page - 1 }) }, "\u2190"), q.page + 1, /* @__PURE__ */ React.createElement("button", { disabled: rows.length <= 36, onClick: () => update({ page: q.page + 1 }) }, "\u2192"))))));
  }
  ReactDOM.render(/* @__PURE__ */ React.createElement(App, null), document.getElementById("root"));
})();
