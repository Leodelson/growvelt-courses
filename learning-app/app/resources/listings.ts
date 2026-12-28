import "server-only";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { resourceMarket } from "@/app/lib/resources/access";
import type { Resource } from "./resource-detail";

export async function listings() {
  const market = resourceMarket();
  if (!market.storefront || process.env.GROWVELT_RESOURCES === "off") return [];
  const {data,error} = await createAdminClient().rpc("resource_catalogue_with_authors",{principal:null});
  if (error || !Array.isArray(data?.catalogue)) return null;
  return (data.catalogue as Resource[]).filter(item => !item.naira || market.selling);
}
