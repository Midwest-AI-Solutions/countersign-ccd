import "dotenv/config";
import { createMerchantApp } from "./app.js";

const PORT = Number(process.env.MERCHANT_PORT || 4021);
const app = createMerchantApp();

app.listen(PORT, () => {
  console.log(`[countersign-ccd/merchant-api] listening on http://localhost:${PORT}`);
});
