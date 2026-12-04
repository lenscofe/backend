import { ApiError } from "../lib/errors";
import { OrderError } from "../services/orders";

/** Maps domain errors from the order service to HTTP errors. Unknown errors pass through (500). */
export function toApiError(err: unknown): unknown {
  if (!(err instanceof OrderError)) return err;
  switch (err.code) {
    case "not_found":
      return new ApiError(404, "not_found", err.message);
    case "closed":
    case "unavailable":
    case "out_of_stock":
    case "invalid_transition":
      return new ApiError(409, err.code, err.message);
  }
}
