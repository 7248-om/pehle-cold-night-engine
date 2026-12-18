const BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = Boolean(extra.retryable);
    this.alternativeBundleId = extra.alternative_bundle_id ?? null;
  }
}

const lite = import.meta.env.VITE_API_MODE === "lite";
const sessions = new Map();

async function session(runId, actor) {
  const key = runId + "/" + actor;
  if (!sessions.has(key)) {
    sessions.set(key, request("/local/session", {
      method: "POST", anonymous: true, body: { run_id: runId, actor },
    }).then(data => data.token).catch(error => {
      sessions.delete(key);
      throw error;
    }));
  }
  return sessions.get(key);
}

async function request(path, { method = "GET", role = "coordinator", actorId = "C1",
                               body, anonymous = false, scope, clock = false } = {}) {
  const headers = {};
  if (lite) {
    headers["x-pehle-role"] = role;
    headers["x-pehle-actor-id"] = actorId;
  } else if (!anonymous) {
    const runId = scope || path.match(/^\/v1\/runs\/([^/]+)/)?.[1];
    headers.authorization = "Bearer " + await session(runId, actorId);
    if (clock) headers["x-pehle-local"] = "1";
  }
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new ApiError(0, "NETWORK_ERROR", err?.message || "Unable to reach Pehle API.", {
      retryable: true,
    });
  }

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(response.status, "BACKEND_UNAVAILABLE", "Check that the Pehle server is running.", { retryable: true });
  }
  if (response.status === 401) sessions.clear();
  if (!response.ok) {
    const errObj = data.error || {};
    throw new ApiError(
      response.status,
      errObj.code || "API_ERROR",
      errObj.message || `Request failed (${response.status})`,
      errObj
    );
  }
  return data;
}

export const traceAvailable = !lite;

export function fetchTrace(since = 0) {
  return request(`/local/trace?since=${encodeURIComponent(since)}`, { anonymous: true });
}

export async function startRun(requestId, scenario) {
  const status = lite ? null : await request("/local/status", { anonymous: true });
  return request("/v1/runs", {
    method: "POST", scope: status?.run_id,
    role: "coordinator",
    actorId: "C1",
    body: { scenario, request_id: requestId },
  });
}

export function fetchDecisions(runId, { asOf, farmerId, crop, stage } = {}) {
  const params = new URLSearchParams();
  if (asOf) params.set("as_of", asOf);
  if (farmerId) params.set("farmer_id", farmerId);
  if (crop) params.set("crop", crop);
  if (stage) params.set("stage", stage);
  if (!lite && asOf) {
    return request(`/runs/${encodeURIComponent(runId)}/clock?${params}`, {
      scope: runId, clock: true, method: "POST",
    });
  }
  return request(`/v1/runs/${encodeURIComponent(runId)}/decisions?${params.toString()}`, {
    role: "coordinator",
    actorId: "C1",
  });
}

export function fetchAlert(runId, alertId, farmerId = "F07") {
  return request(`/v1/runs/${encodeURIComponent(runId)}/alerts/${encodeURIComponent(alertId)}`, {
    role: "farmer",
    actorId: farmerId,
  });
}

export function confirmAlert(runId, alertId, farmerId) {
  return request(
    `/v1/runs/${encodeURIComponent(runId)}/alerts/${encodeURIComponent(alertId)}/confirmation`,
    {
      method: "PUT",
      role: "farmer",
      actorId: farmerId,
      body: { farmer_id: farmerId },
    }
  );
}

export function fetchDashboard(runId, asOf) {
  const suffix = lite && asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return request(`/v1/runs/${encodeURIComponent(runId)}/dashboard${suffix}`, {
    role: "coordinator",
    actorId: "C1",
  });
}

export function fetchDispatch(runId, asOf) {
  const suffix = lite && asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return request(`/v1/runs/${encodeURIComponent(runId)}/dispatch${suffix}`, {
    role: "volunteer",
    actorId: "V1",
  });
}

export function claimBundle(runId, bundleId, volunteerId) {
  return request(
    `/v1/runs/${encodeURIComponent(runId)}/bundles/${encodeURIComponent(bundleId)}/claim`,
    {
      method: "PUT",
      role: "volunteer",
      actorId: volunteerId,
      body: { volunteer_id: volunteerId },
    }
  );
}

export function updateDispatch(runId, actorId, body) {
  return request(`/v1/runs/${encodeURIComponent(runId)}/dispatch`, {
    method: "PUT", role: actorId === "C1" ? "coordinator" : "volunteer", actorId, body,
  });
}

export function fetchFieldPlan(runId, { asOf, conservative, crewHours, pumpHours }) {
  const query = new URLSearchParams({ as_of: asOf, conservative: String(!!conservative) });
  if (crewHours != null) query.set("crew_hours", crewHours);
  if (pumpHours != null) query.set("pump_hours", pumpHours);
  return request("/v1/runs/" + encodeURIComponent(runId) + "/field-plan?" + query);
}
