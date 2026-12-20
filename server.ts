import "dotenv/config";
import { createApi } from "./src/api.js";
import { columns } from "./src/db.js";
import { draft } from "./src/agent.js";
const app = createApi({ columns, draft }, process.env.SAFESCHEMA_TOKEN ?? "");
app.listen(3000, "127.0.0.1", () =>
  console.log("Read-only review API listening at http://127.0.0.1:3000"),
);
