if (!window.__chatgptHelperInjected) {
  window.__chatgptHelperInjected = true;

  window.capturedAuthStore = window.capturedAuthStore || {
    authorization: null,
    extraHeaders: {},
  };

  function getCookieDeviceId() {
    try {
      const match =
        typeof document !== "undefined" &&
        document.cookie.match(/oai-did=([^;]+)/);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  }

  // Hook fetch to store Authorization and custom headers when page performs network calls
  if (typeof window !== "undefined" && window.fetch) {
    const originalFetch = window.fetch;
    window.fetch = function (...args) {
      try {
        const url = typeof args[0] === "string" ? args[0] : args[0]?.url;
        if (
          url &&
          (url.includes("/backend-api/") || url.includes("/api/auth/"))
        ) {
          const options = args[1];
          if (options?.headers) {
            let auth = null;
            if (options.headers instanceof Headers) {
              auth = options.headers.get("Authorization");
            } else if (typeof options.headers === "object") {
              auth =
                options.headers.Authorization || options.headers.authorization;
            }
            if (auth) {
              window.capturedAuthStore.authorization = auth;
            }
          }
        }
      } catch {
        // Ignore interception errors
      }
      return originalFetch.apply(this, args);
    };
  }

  window.addEventListener("message", async (event) => {
    if (
      event.origin !== window.location.origin &&
      event.origin !== "https://chatgpt.com" &&
      event.origin !== "https://chat.openai.com"
    ) {
      return;
    }
    if (event.data?.source !== "chatgpt-exporter-ext") return;
    if (event.data?.type !== "fetch_conversation") return;

    const { convId, token, requestId, includeImages } = event.data;
    if (!convId || !/^[a-zA-Z0-9_-]+$/.test(convId)) {
      return;
    }
    const replyOrigin =
      window.location.origin && window.location.origin.startsWith("http")
        ? window.location.origin
        : "https://chatgpt.com";

    // Acknowledge immediately so the caller does not mistake slow image
    // processing for an unresponsive helper.
    window.postMessage(
      { source: "chatgpt-exporter-page", requestId, ack: true },
      replyOrigin,
    );

    try {
      const headers = {
        Accept: "application/json",
      };

      const authToken = token
        ? `Bearer ${token}`
        : window.capturedAuthStore?.authorization;
      if (authToken) {
        headers.Authorization = authToken;
      }

      const deviceId = getCookieDeviceId();
      if (deviceId) {
        headers["oai-device-id"] = deviceId;
      }

      let res = await fetch(
        `https://chatgpt.com/backend-api/conversation/${convId}`,
        {
          headers,
        },
      );
      if (!res.ok) {
        const paginatedRes = await fetch(
          `https://chatgpt.com/backend-api/conversations/${convId}?num_turns=10&include_has_versions=true`,
          {
            headers,
          },
        );
        if (paginatedRes.ok) {
          res = paginatedRes;
        }
      }
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const data = await res.json();

      // If the backend returned a paginated `messages` array, walk backwards
      // through earlier pages so full conversations are exported.
      if (
        Array.isArray(data.messages) &&
        data.page_info?.has_previous_page &&
        data.page_info?.start_cursor
      ) {
        const allMessages = [...data.messages];
        let cursor = data.page_info.start_cursor;
        let hasPrevious = true;
        const seenCursors = new Set();
        const MAX_PAGES = 100;

        for (let page = 0; page < MAX_PAGES && hasPrevious && cursor; page++) {
          if (!/^[a-zA-Z0-9_-]+$/.test(cursor)) {
            throw new Error("Invalid pagination cursor");
          }
          if (seenCursors.has(cursor)) {
            throw new Error("Pagination cursor cycle detected");
          }
          seenCursors.add(cursor);
          const pageUrl = new URL(
            `/backend-api/conversations/${encodeURIComponent(convId)}/messages`,
            "https://chatgpt.com",
          );
          pageUrl.searchParams.set("before", cursor);
          pageUrl.searchParams.set("num_turns", "10");
          pageUrl.searchParams.set("include_has_versions", "true");
          const pageRes = await fetch(pageUrl.toString(), { headers });
          if (!pageRes.ok) {
            throw new Error(
              `Paginated conversation request failed: ${pageRes.status}`,
            );
          }
          const pageData = await pageRes.json();
          if (
            Array.isArray(pageData.messages) &&
            pageData.messages.length > 0
          ) {
            allMessages.unshift(...pageData.messages);
          }
          hasPrevious = Boolean(pageData.page_info?.has_previous_page);
          cursor = pageData.page_info?.start_cursor || null;
        }
        if (hasPrevious) {
          throw new Error("Conversation pagination incomplete");
        }

        data.messages = allMessages;
      }

      let images = {};
      if (includeImages) {
        const fileIds = new Set();
        const collectImagePointer = (part) => {
          if (
            part &&
            part.content_type === "image_asset_pointer" &&
            part.asset_pointer
          ) {
            fileIds.add(part.asset_pointer.split("://")[1]);
          }
        };
        // Legacy `mapping` tree shape…
        for (const node of Object.values(data.mapping || {})) {
          const msg = node.message;
          if (msg && msg.content && Array.isArray(msg.content.parts)) {
            for (const part of msg.content.parts) {
              collectImagePointer(part);
            }
          }
        }
        // …and the newer `messages` array shape.
        if (Array.isArray(data.messages)) {
          for (const msg of data.messages) {
            if (msg && msg.content && Array.isArray(msg.content.parts)) {
              for (const part of msg.content.parts) {
                collectImagePointer(part);
              }
            }
          }
        }

        const entries = await Promise.all(
          [...fileIds].map(async (id) => {
            try {
              const b64 = await fetchImageAsBase64(id, token);
              return [id, b64];
            } catch (e) {
              console.error("[AI Exporter] Error fetching image:", id, e);
              return [id, null];
            }
          }),
        );
        images = Object.fromEntries(entries.filter(([, b64]) => b64 !== null));
      }

      const replyOrigin =
        window.location.origin && window.location.origin.startsWith("http")
          ? window.location.origin
          : "https://chatgpt.com";

      window.postMessage(
        { source: "chatgpt-exporter-page", requestId, data, images },
        replyOrigin,
      );
    } catch (err) {
      const replyOrigin =
        window.location.origin && window.location.origin.startsWith("http")
          ? window.location.origin
          : "https://chatgpt.com";

      window.postMessage(
        { source: "chatgpt-exporter-page", requestId, error: err.message },
        replyOrigin,
      );
    }
  });

  async function fetchImageAsBase64(fileId, token) {
    try {
      const dlRes = await fetch(
        `https://chatgpt.com/backend-api/files/download/${fileId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!dlRes.ok) return null;
      const { download_url } = await dlRes.json();
      if (!download_url) return null;

      const imgRes = await fetch(download_url);
      if (!imgRes.ok) return null;

      const blob = await imgRes.blob();
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch (e) {
      console.error("[AI Exporter] fetchImageAsBase64 error:", e);
      return null;
    }
  }
}
