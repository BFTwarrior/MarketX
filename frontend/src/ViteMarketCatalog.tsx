import { usePublicSpotCatalog } from "@/hooks/usePublicSpotCatalog";

/** Preview loads public instruments without the account or ranking workers. */
export function ViteMarketCatalog() {
  usePublicSpotCatalog();
  return null;
}
