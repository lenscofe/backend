import { OpenAPIHono, type z } from "@hono/zod-openapi";
import { fieldErrors } from "../lib/validation";
import { errorBody } from "../lib/errors";
import { ErrorSchema } from "./schemas";

/** `{ description, content: application/json }` for a response or request body. */
export function json<T extends z.ZodType>(schema: T, description = "OK") {
  return { description, content: { "application/json": { schema } } } as const;
}

export function body<T extends z.ZodType>(schema: T) {
  return { body: { required: true, content: { "application/json": { schema } } } } as const;
}

const ERROR_DESCRIPTIONS = {
  401: "Not signed in, or the Telegram session is invalid",
  404: "Not found",
  409: "Conflict (sold out, closed, invalid status change, duplicate)",
  422: "Validation failed; `error.fields` lists the problems",
  429: "Rate limited; see Retry-After",
  503: "Feature not configured",
} as const;

/** Standard error responses for a route, e.g. `...errors(404, 422)`. */
export function errors<C extends keyof typeof ERROR_DESCRIPTIONS>(...codes: C[]) {
  return Object.fromEntries(codes.map((c) => [c, json(ErrorSchema, ERROR_DESCRIPTIONS[c])])) as {
    [K in C]: ReturnType<typeof json<typeof ErrorSchema>>;
  };
}

/** A router whose request-validation failures return our standard 422 error body. */
export function router<E extends object = object>() {
  return new OpenAPIHono<E extends { Variables: object } ? E : { Variables: object }>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          errorBody("validation_failed", "Please check the highlighted fields.", fieldErrors(result.error)),
          422,
        );
      }
    },
  });
}

export const iso = (d: Date) => d.toISOString();
