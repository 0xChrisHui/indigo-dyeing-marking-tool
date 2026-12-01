import { z } from "zod";
import { clientIp } from "@/lib/routing";
import { uploadInput } from "@/lib/uploads";
import { addTerm, changeCopy, createCopy, disableTerm } from "@/features/content-library/copy";
import { queueSample } from "@/features/content-library/generation";
import { finishSampleUpload, registerSampleUpload, serveSampleImage, uploadToken } from "@/features/content-library/media";
import { copyInput, generationInput, reviewCopy, sampleChanges, sampleId, sampleInput, termInput } from "@/features/content-library/model";
import { changeSample, sampleMedia, saveDraft } from "@/features/content-library/samples";
import { libraryAdmin, notFoundResponse, samplePrefix } from "@/features/content-library/scope";

type Context = { params: Promise<{ action: string[] }> };
const error = (code: string, status = 422, message?: string) => Response.json({ code, message }, { status });
const invalid = () => error("invalid_input", 400);
const empty = () => new Response(null, { status: 204 });
const conflict = (code: string) => error(code, 409);

export async function GET(request: Request, { params }: Context) {
  const scope = await libraryAdmin(request);
  if (!scope) return notFoundResponse();
  const [area, id, verb, extra] = (await params).action;
  if (area !== "samples" || verb !== "image" || extra !== undefined || !sampleId.safeParse(id).success || !id) return notFoundResponse();
  const sample = await sampleMedia(id, samplePrefix(scope.run), scope);
  return sample ? serveSampleImage(sample, clientIp(request.headers)) : notFoundResponse();
}

export async function POST(request: Request, { params }: Context) {
  const scope = await libraryAdmin(request);
  if (!scope) return notFoundResponse();
  const [area, id, verb, extra] = (await params).action;
  if (extra !== undefined) return notFoundResponse();
  if (area === "uploads" && id === "token" && verb === undefined) return uploadToken(request, scope);
  const body: unknown = verb === undefined ? await request.json().catch(() => null) : null;

  if (area === "uploads" && id === "intent" && verb === undefined) {
    const input = uploadInput.safeParse(body);
    if (!input.success) return invalid();
    const intent = await registerSampleUpload(scope, input.data);
    return intent ? Response.json(intent, { status: 201 }) : conflict("invalid_upload");
  }
  if (area === "uploads" && id === "complete" && verb === undefined) {
    const input = z.uuid().safeParse(body);
    if (!input.success) return invalid();
    return await finishSampleUpload(scope, input.data) ? empty() : error("invalid_upload");
  }
  if (area === "samples" && id === undefined) {
    const input = sampleInput.safeParse(body);
    if (!input.success) return invalid();
    const result = await saveDraft(scope, input.data);
    if (result.code === "duplicate_topic") return conflict(result.code);
    if (result.code === "not_found") return notFoundResponse();
    if (result.code) return error(result.code);
    return Response.json(result, { status: 201 });
  }
  if (area === "samples") {
    const sample = sampleId.safeParse(id);
    const action = sampleChanges.safeParse(verb);
    if (!sample.success || !action.success) return notFoundResponse();
    const result = await changeSample(scope, sample.data, action.data);
    if (result === "not_found") return notFoundResponse();
    return result === "invalid_transition" ? conflict(result) : empty();
  }
  if (area === "generate" && id === undefined) {
    const input = generationInput.safeParse(body);
    if (!input.success) return invalid();
    const result = await queueSample(scope, input.data);
    if ("id" in result) return Response.json(result, { status: 202 });
    if (result.code === "not_found") return notFoundResponse();
    if (result.code === "duplicate_topic") return conflict(result.code);
    return error(result.code, 422, "Rewrite the prompt without banned terms.");
  }
  if (area === "copy" && id === undefined) {
    const input = copyInput.safeParse(body);
    if (!input.success) return invalid();
    const result = await createCopy(scope, input.data);
    return result ? Response.json(result, { status: 201 }) : notFoundResponse();
  }
  if (area === "copy") {
    const snippet = z.uuid().safeParse(id);
    const action = reviewCopy.safeParse(verb);
    if (!snippet.success || !action.success) return notFoundResponse();
    const result = await changeCopy(scope, snippet.data, action.data);
    if (result === "not_found") return notFoundResponse();
    if (result === "invalid_transition") return conflict(result);
    return result === "ok" ? empty() : error(result);
  }
  if (area === "banned-terms" && id === undefined) {
    const input = termInput.safeParse(body);
    if (!input.success) return invalid();
    const term = await addTerm(scope, input.data);
    return term ? Response.json(term, { status: 201 }) : invalid();
  }
  if (area === "banned-terms" && verb === "disable") {
    const term = z.uuid().safeParse(id);
    return term.success && await disableTerm(scope, term.data) ? empty() : notFoundResponse();
  }
  return notFoundResponse();
}
