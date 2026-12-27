import { StudioWorkspace } from "@/components/StudioWorkspace";

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; connected?: string; error?: string }>;
}) {
  const params = await searchParams;
  const initialMode = params.mode === "github" ? "github" : "sandbox";

  return (
    <StudioWorkspace
      initialMode={initialMode}
      connected={params.connected === "1"}
      errorMessage={params.error}
    />
  );
}
