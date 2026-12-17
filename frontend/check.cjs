// Vérification permanente du front : typecheck TypeScript strict + build Vite.
// La sortie de node n'est pas visible dans certains shells : on écrit le
// résultat dans check-out.txt, lu ensuite par Jay.
const { spawnSync } = require("child_process");
const fs = require("fs");

function run(args) {
  return spawnSync(process.execPath, args, { encoding: "utf8" });
}

const tsc = run(["node_modules/typescript/bin/tsc", "-p", "tsconfig.app.json", "--noEmit", "--pretty", "false"]);
const tscNode = run([
  "node_modules/typescript/bin/tsc",
  "-p",
  "tsconfig.node.json",
  "--noEmit",
  "--pretty",
  "false",
]);
const build = tsc.status === 0 && tscNode.status === 0 ? run(["node_modules/vite/bin/vite.js", "build"]) : null;

const out = [
  "TSC_APP_STATUS=" + String(tsc.status),
  tsc.stdout || "",
  tsc.stderr || "",
  "TSC_NODE_STATUS=" + String(tscNode.status),
  tscNode.stdout || "",
  "BUILD_STATUS=" + String(build === null ? "skipped" : build.status),
  build ? build.stdout || "" : "",
  build ? build.stderr || "" : "",
].join("\n");

fs.writeFileSync("check-out.txt", out);
