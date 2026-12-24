import { storeOwnerMessage } from "@/lib/conversations";
import { receiveMessages } from "@/lib/incoming";
import { isIgnoredNumber } from "@/lib/phone";
import { isValidYCloudSignature, parseYCloudEvent, usesYCloud } from "@/lib/ycloud";

export const maxDuration = 60;

/** YCloud sends one event per request. */
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!usesYCloud() || !isValidYCloudSignature(rawBody, request.headers.get("ycloud-signature"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  const { incoming, owner } = parseYCloudEvent(JSON.parse(rawBody));
  let ok = true;
  if (incoming) ok = await receiveMessages([incoming]);
  if (owner && !isIgnoredNumber(owner.to)) {
    try {
      await storeOwnerMessage(owner);
    } catch (error) {
      ok = false;
      console.error("Could not save the owner's message", owner.id, error);
    }
  }
  return new Response(ok ? "OK" : "Error", { status: ok ? 200 : 500 });
}
