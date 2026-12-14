import { createFileRoute } from "@tanstack/react-router";
import SellerPortal from "@/components/SellerPortal";
export const Route = createFileRoute("/seller")({
  head:()=>({meta:[{title:"Seller Dashboard | PreStore"},{name:"description",content:"Sell original presets, plugins and editing products on PreStore."}]}),
  component:SellerPortal,
});
