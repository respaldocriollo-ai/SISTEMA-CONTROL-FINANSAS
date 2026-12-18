interface Environment {
  APP_VERSION?: string;
}

export default {
  fetch(request: Request, env: Environment): Response {
    const requestId = crypto.randomUUID();
    const path = new URL(request.url).pathname;
    const headers = {
      "cache-control": "no-store",
      "x-request-id": requestId,
    };

    if (path === "/api/v1/health" && request.method === "GET") {
      return Response.json({ status: "ok", version: env.APP_VERSION ?? "unknown" }, { headers });
    }

    if (path === "/api/v1/health") {
      return Response.json({ code: "METHOD_NOT_ALLOWED", requestId }, {
        status: 405, headers: { ...headers, allow: "GET" },
      });
    }

    return Response.json({ code: "NOT_FOUND", requestId }, { status: 404, headers });
  },
};
