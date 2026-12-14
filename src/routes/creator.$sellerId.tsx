import { createFileRoute } from "@tanstack/react-router";
import CreatorStorefront from "@/components/CreatorStorefront";
export const Route = createFileRoute("/creator/$sellerId")({
  head:()=>({meta:[{title:"Creator Storefront | PreStore"},{name:"description",content:"Editing products from PreStore marketplace creators."}]}),
  component:CreatorStorefront
});
