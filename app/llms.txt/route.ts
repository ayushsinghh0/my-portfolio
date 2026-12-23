import { plainWords } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  return new Response(plainWords(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
