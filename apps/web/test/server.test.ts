import assert from "node:assert/strict";
import { connect } from "node:net";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

/** The status line for a raw request target, which fetch would tidy up first. */
function statusOf(port: number, target: string): Promise<string> {
  return new Promise((done, fail) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.write(`GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
    });
    let reply = "";
    socket.on("data", (chunk) => (reply += chunk));
    socket.on("end", () => done(reply.split(" ")[1]));
    socket.on("error", fail);
  });
}

test("a malformed address gets an error and the server carries on", async () => {
  // Plain JavaScript shared with the desktop app, so it is not in build/.
  const { startServer } = await import(pathToFileURL(resolve("tools/server.js")).href);
  const server = await startServer(process.cwd());
  try {
    for (const target of ["/%", "/%E0%A4%A", "//"]) {
      assert.equal(await statusOf(server.port, target), "400", target);
    }
    assert.equal(await statusOf(server.port, "/missing"), "404");
    assert.equal(await statusOf(server.port, "/"), "200");
  } finally {
    await server.close();
  }
});
