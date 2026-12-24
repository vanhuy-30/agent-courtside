import { dirname, join } from "node:path";
import { exec } from "../adapters/exec.ts";
import { startServer } from "../server/http.ts";
import { parse, wholeNumber } from "./args.ts";
import { programPath } from "./setup.ts";
import { print, printError, say } from "./say.ts";

const DEFAULT_PORT = "4455";

export async function ui(args: string[]): Promise<number> {
  const { values } = parse(args, { port: { type: "string" }, "no-open": { type: "boolean" } }, { names: [] });
  const program = programPath();
  const server = await startServer({ port: wholeNumber(values.port ?? DEFAULT_PORT, "--port", 65_535), uiFolder: join(dirname(program), "ui"), setupCommand: `node "${program}" setup` });
  print(say("cli.ui.ready", { url: server.url }));
  if (!values["no-open"]) {
    const opened = await exec(process.platform === "darwin" ? "open" : "xdg-open", [server.url]);
    if (opened.code !== 0) printError(say("cli.ui.open_failed"));
  }
  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  await server.close();
  return 0;
}
