import { createFileRoute } from "@tanstack/react-router";
import StoreHome from "@/components/StoreHome";
import { grades, lookAsset } from "@/lib/color-presets";
import { pageMeta } from "@/data/site";

export const Route = createFileRoute("/product/$productId")({
  head: ({ params }) => {
    const preset = grades.find((g) => g.id === params.productId);
    return pageMeta({
      title: (preset ? preset.name + " · Free LUT" : "Editing tools") + " — Rajeev Keer",
      description: preset
        ? preset.detail +
          ". Preview the look, compare frames and download a free 33-point .cube LUT."
        : "View the demo, file details and compatibility for this editing product.",
      image: preset ? lookAsset(preset) : undefined,
      path: "/product/" + encodeURIComponent(params.productId),
    });
  },
  component: Product,
});
function Product() {
  const { productId } = Route.useParams();
  return <StoreHome key={productId} productId={productId} />;
}
