import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/admin/recommendations";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toUpperCase();
  const admin = createServiceClient();

  let query = admin.from("nse_symbols").select("symbol").order("symbol", { ascending: true });
  if (q) {
    query = query.ilike("symbol", `%${q}%`).limit(50);
  } else {
    query = query.limit(15);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Symbol lookup failed" }, { status: 500 });
  }

  const rows = (data ?? []).map((r) => r.symbol as string);
  const ranked = q
    ? [
        ...rows.filter((s) => s.startsWith(q)),
        ...rows.filter((s) => !s.startsWith(q)),
      ].slice(0, 15)
    : rows.slice(0, 15);

  return NextResponse.json(
    { items: ranked.map((symbol) => ({ symbol })) },
    { headers: { "Cache-Control": "private, max-age=30" } }
  );
}
