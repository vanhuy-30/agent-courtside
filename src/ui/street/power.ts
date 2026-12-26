export type Power = "ready" | "software" | "none";

/** Names of drivers that draw with the processor. Some browsers use them without saying so. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function contextFor(attributes: WebGLContextAttributes): { driver: string } | null {
  const context = document.createElement("canvas").getContext("webgl2", attributes);
  if (!context) return null;
  const info = context.getExtension("WEBGL_debug_renderer_info");
  const driver = String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return { driver };
}

/**
 * Can this machine draw the street? Without a graphics card the processor has to do it, and the agents need that more.
 * The answer stays in this page: nothing about the machine is stored or sent.
 */
export function graphicsPower(): Power {
  const fast = contextFor({ failIfMajorPerformanceCaveat: true });
  if (fast && !SOFTWARE.test(fast.driver)) return "ready";
  return fast ?? contextFor({}) ? "software" : "none";
}
