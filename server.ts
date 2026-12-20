import "dotenv/config";
import { createApi } from "./src/api.js";
import { columns, apply } from "./src/db.js";
import { draft } from "./src/agent.js";
const app = createApi(
  { columns, apply, draft },
  process.env.SAFESCHEMA_TOKEN ?? "",
  process.env.SAFESCHEMA_ENABLE_WRITES === "true",
);
app.listen(3000, "127.0.0.1", () =>
  console.log("Review API listening at http://127.0.0.1:3000"),
);
