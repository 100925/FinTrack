async function api(path, method = "GET", body) {
  const upload = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
    headers: {
      "X-FinTrack": "1",
      ...(!upload && body ? { "Content-Type": "application/json" } : {}),
    },
    body: upload ? body : JSON.stringify(body),
  }).catch((error) => {
    if (error.name === "TimeoutError")
      throw new Error(
        "Request timed out. Reload to check whether the change was saved.",
      );
    throw new Error(
      "Connection lost. Check your network and reload before retrying.",
    );
  });
  const data = await res
    .json()
    .catch(() => ({ error: "Could not reach the Flask API." }));
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Unexpected server response. Reload before retrying.");
  if (!res.ok || data.error)
    throw Object.assign(new Error(data.error || "Request failed."), {
      status: res.status,
    });
  return data;
}

export { api };
