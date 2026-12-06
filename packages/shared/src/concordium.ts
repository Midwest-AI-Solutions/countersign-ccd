export const CONCORDIUM_TESTNET_GRPC_HOST = "grpc.testnet.concordium.com";
export const CONCORDIUM_TESTNET_GRPC_PORT = 20000;

export const CIS_8004_TESTNET_INDEX = 12802n;
export const CIS_8004_TESTNET_SUBINDEX = 0n;
export const CIS_8_TESTNET_INDEX = 12801n;
export const CIS_8_TESTNET_SUBINDEX = 0n;

export const AGENT_REGISTRY_MCP_BASE = "https://agent-registry-mcp.concordium.com";

export const VCHF_TOKEN_ID = "VCHF";
export const VCHF_DECIMALS = 6;

export type ConcordiumNetwork = "testnet" | "mainnet";

export function formatTokenAmount(
  minorUnits: string | bigint | number,
  decimals = VCHF_DECIMALS,
  symbol = VCHF_TOKEN_ID
): string {
  const value = typeof minorUnits === "bigint" ? minorUnits : BigInt(String(minorUnits));
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = (abs % scale).toString().padStart(decimals, "0");
  // Trim trailing zeros while preserving at least 2 decimal places for Swiss Franc readability
  const trimmedFrac = frac.replace(/0+$/, "").padEnd(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${trimmedFrac} ${symbol}`;
}

export function parseTokenAmountToMinor(
  displayAmount: string | number,
  decimals = VCHF_DECIMALS
): bigint {
  const normalized = String(displayAmount).trim();
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid token amount: ${normalized}`);
  }
  const [wholePart, fracPart = ""] = normalized.split(".");
  if (fracPart.length > decimals) {
    throw new Error(`Amount ${normalized} exceeds ${decimals} decimals`);
  }
  const paddedFrac = fracPart.padEnd(decimals, "0");
  return BigInt(wholePart) * 10n ** BigInt(decimals) + BigInt(paddedFrac || "0");
}

export function buildCcdExplorerTxUrl(
  txHash: string,
  network: ConcordiumNetwork = "testnet"
): string {
  const prefix = network === "testnet" ? "https://ccdexplorer.io/testnet" : "https://ccdexplorer.io/mainnet";
  return `${prefix}/transaction/${txHash}`;
}

export function buildCcdExplorerContractUrl(
  index: number | bigint,
  subindex: number | bigint = 0,
  network: ConcordiumNetwork = "testnet"
): string {
  const prefix = network === "testnet" ? "https://ccdexplorer.io/testnet" : "https://ccdexplorer.io/mainnet";
  return `${prefix}/instance/${index.toString()}/${subindex.toString()}`;
}

export function buildCcdExplorerAccountUrl(
  address: string,
  network: ConcordiumNetwork = "testnet"
): string {
  const prefix = network === "testnet" ? "https://ccdexplorer.io/testnet" : "https://ccdexplorer.io/mainnet";
  return `${prefix}/account/${address}`;
}

export function buildBadgeCheckUrl(identifier: string): string {
  return `${AGENT_REGISTRY_MCP_BASE}/v1/badge-check/${encodeURIComponent(identifier)}`;
}
