// Minimal Ollama stand-in for end-to-end tests: GET /api/tags and POST /api/chat (streaming NDJSON).
import http from "node:http";

const WORDS = "Start with Docker basics, then learn Compose and finally Kubernetes.".split(" ");
const port = Number(process.env.MOCK_OLLAMA_PORT ?? 11435);

http
  .createServer((req, res) => {
    if (req.url === "/api/tags") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ models: [{ name: "llama3.2:latest" }] }));
    }
    if (req.url === "/api/chat" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", async () => {
        const { stream } = JSON.parse(body);
        if (!stream) {
          res.setHeader("Content-Type", "application/json");
          // not valid roadmap JSON → exercises the backend's validation + fallback path
          return res.end(JSON.stringify({ message: { role: "assistant", content: "sorry, no json today" }, done: true }));
        }
        res.setHeader("Content-Type", "application/x-ndjson");
        for (const w of WORDS) {
          res.write(JSON.stringify({ message: { role: "assistant", content: w + " " }, done: false }) + "\n");
          await new Promise((r) => setTimeout(r, 350));
        }
        res.end(JSON.stringify({ message: { role: "assistant", content: "" }, done: true }) + "\n");
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  })
  .listen(port, () => console.log(`mock ollama on ${port}`));
