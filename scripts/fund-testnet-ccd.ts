import "dotenv/config";

async function main() {
  const address = process.argv[2] || process.env.SPONSOR_ACCOUNT_ADDRESS;
  if (!address || address.includes("Demo")) {
    console.error("Usage: pnpm fund:ccd <CONCORDIUM_TESTNET_ACCOUNT_ADDRESS>");
    process.exit(1);
  }

  const url = `https://wallet-proxy.testnet.concordium.com/v0/testnetGTUDrop/${encodeURIComponent(address)}`;
  console.log(`Requesting Concordium Testnet CCD faucet drop:\n  PUT ${url}`);

  const res = await fetch(url, { method: "PUT" });
  const text = await res.text();
  console.log(`Status: ${res.status}`);
  console.log(`Response: ${text}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
