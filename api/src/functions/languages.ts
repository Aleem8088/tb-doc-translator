import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { SUPPORTED_LANGUAGES } from "../languages";

/** Returns the list of languages the UI should offer. */
export async function languages(
  _request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  return {
    status: 200,
    jsonBody: { languages: SUPPORTED_LANGUAGES },
    headers: { "Cache-Control": "public, max-age=3600" },
  };
}

app.http("languages", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "languages",
  handler: languages,
});
