const BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = Boolean(extra.retryable);
  }
}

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

async function request(path, { method = "GET", actorId = "C1", body,
                               anonymous = false, scope, clock = false } = {}) {
  const headers = {};
  if (!anonymous) {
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

// Sick-plant photo helper. The server holds the AI key; the browser only sends the photo.
export function plantCheckStatus(runId, farmerId) {
  return request(`/v1/runs/${encodeURIComponent(runId)}/plant-check`, { actorId: farmerId });
}
export function askAboutPlant(runId, farmerId, body) {
  return request(`/v1/runs/${encodeURIComponent(runId)}/plant-check`, { method: "POST", actorId: farmerId, body });
}

export function fetchTrace(since = 0) {
  return request(`/local/trace?since=${encodeURIComponent(since)}`, { anonymous: true });
}

export async function startRun(requestId, scenario) {
  const status = await request("/local/status", { anonymous: true });
  return request("/v1/runs", {
    method: "POST", scope: status.run_id,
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
  if (asOf) {
    return request(`/runs/${encodeURIComponent(runId)}/clock?${params}`, {
      scope: runId, clock: true, method: "POST",
    });
  }
  return request(`/v1/runs/${encodeURIComponent(runId)}/decisions?${params.toString()}`, {
    actorId: "C1",
  });
}

export function fetchAlert(runId, alertId, farmerId = "F07") {
  return request(`/v1/runs/${encodeURIComponent(runId)}/alerts/${encodeURIComponent(alertId)}`, {
    actorId: farmerId,
  });
}

export function confirmAlert(runId, alertId, farmerId) {
  return request(
    `/v1/runs/${encodeURIComponent(runId)}/alerts/${encodeURIComponent(alertId)}/confirmation`,
    {
      method: "PUT",
      actorId: farmerId,
      body: { farmer_id: farmerId },
    }
  );
}

// Stage 1: one farm, one night. The farm's owner reads it and opens its alert.
const farmPath = (runId, farmId) => `/v1/runs/${encodeURIComponent(runId)}/farms/${encodeURIComponent(farmId)}`;

export function fetchNight(runId, { farmId, farmerId, asOf }) {
  return request(`${farmPath(runId, farmId)}/night?${new URLSearchParams({ as_of: asOf })}`, { actorId: farmerId });
}

export function openFarmAlert(runId, { farmId, farmerId }) {
  return request(`${farmPath(runId, farmId)}/alert/opened`, { method: "PUT", actorId: farmerId, body: {} });
}

export function fetchDashboard(runId) {
  return request(`/v1/runs/${encodeURIComponent(runId)}/dashboard`, {
    actorId: "C1",
  });
}

export function fetchFieldPlan(runId, { asOf, conservative, crewHours, pumpHours }) {
  const query = new URLSearchParams({ as_of: asOf, conservative: String(!!conservative) });
  if (crewHours != null) query.set("crew_hours", crewHours);
  if (pumpHours != null) query.set("pump_hours", pumpHours);
  return request("/v1/runs/" + encodeURIComponent(runId) + "/field-plan?" + query);
}

// Read-only strategy, resource, outage and money comparison for the coordinator.
export function fetchFieldComparison(runId, { asOf, crewHours, pumpHours, target, pumpDown }) {
  const query = new URLSearchParams({ as_of: asOf });
  if (crewHours != null) query.set("crew_hours", crewHours);
  if (pumpHours != null) query.set("pump_hours", pumpHours);
  if (target != null) query.set("target", target);
  if (pumpDown) query.set("pump_down", pumpDown);
  return request("/v1/runs/" + encodeURIComponent(runId) + "/field-plan/compare?" + query);
}

// Read-only multi-night comparison keeping each night's tasks separate.
export function fetchMultiNight(runId, { nights, crewHours, pumpHours, conservative } = {}) {
  const query = new URLSearchParams();
  if (nights?.length) query.set("nights", nights.join(","));
  if (crewHours != null) query.set("crew_hours", crewHours);
  if (pumpHours != null) query.set("pump_hours", pumpHours);
  if (conservative != null) query.set("conservative", String(!!conservative));
  return request("/v1/runs/" + encodeURIComponent(runId) + "/field-plan/multi-night?" + query);
}

export function writeFarmStep(runId, { farmId, farmerId }, step, body) {
  return request(`${farmPath(runId, farmId)}/${step}`, {
    method: step === "plan" ? "POST" : "PUT", actorId: farmerId, body,
  });
}
