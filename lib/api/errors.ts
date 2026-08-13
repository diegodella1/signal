import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
    public readonly retryable = false,
  ) {
    super(message);
  }
}

export function requestId(request?: Request) {
  const candidate = request?.headers.get("cf-ray") ?? request?.headers.get("x-request-id");
  return candidate && /^[a-zA-Z0-9._:-]{1,80}$/.test(candidate) ? candidate : crypto.randomUUID();
}

export function jsonWithRequestId(data: Record<string, unknown>, id: string, init?: ResponseInit) {
  return NextResponse.json({ ...data, requestId: id }, init);
}

export function errorResponse(error: unknown, id: string) {
  const serviceError = error instanceof ServiceError
    ? error
    : error instanceof ZodError
      ? new ServiceError("VALIDATION_ERROR", "Request data is invalid.", 400)
      : new ServiceError("INTERNAL_ERROR", "SIGNAL could not complete this request.", 500, true);
  if (!(error instanceof ServiceError) && !(error instanceof ZodError)) {
    console.error(JSON.stringify({ level: "error", requestId: id, code: serviceError.code, error: String(error) }));
  }
  return NextResponse.json(
    {
      error: {
        code: serviceError.code,
        message: serviceError.message,
        retryable: serviceError.retryable,
      },
      requestId: id,
    },
    { status: serviceError.status },
  );
}
