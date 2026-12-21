(() => {
  if (window.__lumoExportHelperLoaded) return;
  window.__lumoExportHelperLoaded = true;

  let activeCapture = null;

  function finishActive(token, payload) {
    if (!activeCapture || activeCapture.token !== token) return;
    const { cleanup } = activeCapture;
    activeCapture = null;
    cleanup();
    window.postMessage(
      { type: "RspLumoExportCapture", token, ...payload },
      window.location.origin,
    );
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.source !== window) return;

    const data = event.data;
    if (!data || typeof data !== "object") return;

    if (data.type === "CancelLumoExportCapture") {
      if (activeCapture && activeCapture.token === data.token) {
        const { cleanup } = activeCapture;
        activeCapture = null;
        cleanup();
      }
      return;
    }

    if (data.type !== "ReqLumoExportCapture" || typeof data.token !== "string") {
      return;
    }

    // Cancel any stale capture before arming a new one
    if (activeCapture) {
      const { cleanup } = activeCapture;
      activeCapture = null;
      cleanup();
    }

    const token = data.token;
    const timeoutMs =
      typeof data.timeoutMs === "number" && data.timeoutMs > 0
        ? Math.min(data.timeoutMs, 10_000)
        : 5_000;

    const origCreateObjectURL = URL.createObjectURL;
    const origAnchorClick = HTMLAnchorElement.prototype.click;
    const blobsByUrl = new Map();
    let timer = null;
    let restored = false;

    const cleanup = () => {
      if (restored) return;
      restored = true;
      if (timer) clearTimeout(timer);
      URL.createObjectURL = origCreateObjectURL;
      HTMLAnchorElement.prototype.click = origAnchorClick;
      blobsByUrl.clear();
    };

    URL.createObjectURL = function (obj) {
      const url = origCreateObjectURL.call(this, obj);
      if (obj instanceof Blob) {
        blobsByUrl.set(url, obj);
      }
      return url;
    };

    HTMLAnchorElement.prototype.click = function () {
      const href = this.getAttribute("href") || "";
      const downloadName = (this.getAttribute("download") || "").toLowerCase();
      const blob = blobsByUrl.get(href);
      const isJsonBlob =
        blob &&
        (downloadName.endsWith(".json") ||
          (blob.type && blob.type.toLowerCase().includes("json")));

      if (isJsonBlob) {
        blob
          .text()
          .then((jsonText) => {
            finishActive(token, { ok: true, jsonText });
          })
          .catch((err) => {
            finishActive(token, {
              ok: false,
              error: err?.message || "Failed to read exported JSON blob",
            });
          });
        // Suppress the actual browser download prompt
        return;
      }

      return origAnchorClick.apply(this, arguments);
    };

    timer = setTimeout(() => {
      finishActive(token, {
        ok: false,
        error: "Timed out waiting for Lumo export download",
      });
    }, timeoutMs);

    activeCapture = { token, cleanup };
    window.postMessage(
      { type: "AckLumoExportCapture", token },
      window.location.origin,
    );
  });
})();
