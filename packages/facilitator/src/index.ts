import "dotenv/config";
import { createFacilitatorApp } from "./app.js";

const PORT = Number(process.env.FACILITATOR_PORT || 4020);
const { app, deps } = createFacilitatorApp();

app.listen(PORT, () => {
  console.log(`[countersign-ccd/facilitator] listening on http://localhost:${PORT}`);
  console.log(
    `[countersign-ccd/facilitator] network=${deps.settler.network} mode=${deps.settler.mode} sponsor=${deps.settler.sponsorAddress}`
  );
});
