/** Starts the built program against the fake `gh`. Used by the UI tests, and by hand to look at the sample data. */
import { spawn } from "node:child_process";
import { createWorld, type World, type WorldOptions } from "../fixtures/world.ts";

export interface Running {
  url: string;
  world: World;
  stop: () => Promise<void>;
}

export async function serve(options: WorldOptions = {}, port = 0): Promise<Running> {
  const world = createWorld(options);
  const child = spawn(process.execPath, ["plugin/dist/courtside.mjs", "ui", "--no-open", "--port", String(port)], { env: world.env, stdio: ["ignore", "pipe", "inherit"] });
  const url = await new Promise<string>((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`the server stopped with code ${code}`)));
    child.stdout.on("data", (text: Buffer) => {
      const found = /http:\/\/127\.0\.0\.1:\d+/.exec(text.toString());
      if (found) resolve(found[0]);
    });
  });
  return {
    url,
    world,
    stop: () =>
      new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", () => resolve());
        child.kill("SIGTERM");
      }),
  };
}
