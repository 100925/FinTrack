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
  }).catch(() => {
    throw new Error(
      "Connection lost. Check your network and reload before retrying.",
    );
  });
  const data = await res
    .json()
    .catch(() => ({ error: "Could not reach the Flask API." }));
  if (!res.ok || data.error)
    throw Object.assign(new Error(data.error || "Request failed."), {
      status: res.status,
    });
  return data;
}

export { api };
