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

async function request(path, { method = "GET", role = "coordinator", actorId = "C1", body } = {}) {
  const headers = {
    "x-pehle-role": role,
    "x-pehle-actor-id": actorId,
  };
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
  const data = text ? JSON.parse(text) : {};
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

export function startRun(requestId) {
  return request("/v1/runs", {
    method: "POST",
    role: "coordinator",
    actorId: "C1",
    body: { scenario: "community.demo", request_id: requestId },
  });
}

export function fetchDecisions(runId, { asOf, farmerId, crop, stage } = {}) {
  const params = new URLSearchParams();
  if (asOf) params.set("as_of", asOf);
  if (farmerId) params.set("farmer_id", farmerId);
  if (crop) params.set("crop", crop);
  if (stage) params.set("stage", stage);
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
  const suffix = asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return request(`/v1/runs/${encodeURIComponent(runId)}/dashboard${suffix}`, {
    role: "coordinator",
    actorId: "C1",
  });
}

export function fetchDispatch(runId, asOf) {
  const suffix = asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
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
